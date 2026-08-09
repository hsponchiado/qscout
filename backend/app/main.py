from __future__ import annotations

import asyncio
import hashlib
import os
import re
import time
from dataclasses import dataclass
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Iterable
from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup, Tag
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, HttpUrl


# Load the developer's local environment when the API is started from the
# backend directory or the project root. Explicit shell variables still win.
load_dotenv(Path(__file__).resolve().parents[1] / ".env")
load_dotenv(Path(__file__).resolve().parents[2] / ".env.local")

app = FastAPI(title="QScout API", version="0.3.0")

web_origin = os.getenv("QSCOUT_WEB_ORIGIN", "http://localhost:3000")
web_origins = sorted(
    {
        web_origin,
        "http://localhost:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3001",
    }
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=web_origins,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


class Opportunity(BaseModel):
    id: str = ""
    title: str
    organization: str
    source_url: HttpUrl
    deadline: date | None = None
    posted_at: datetime | None = None
    category: str
    description: str
    tags: list[str] = Field(default_factory=list)
    estimated_time: str = "Varies"
    last_checked: datetime | None = None
    is_posting: bool = False


@dataclass(frozen=True)
class SourcePage:
    name: str
    url: str
    category: str
    fallback_title: str
    fallback_description: str
    fallback_tags: tuple[str, ...]
    section_titles: tuple[str, ...] = ()
    kind: str = "page"
    required_employer: str | None = None
    posting_keyword: str | None = None


# These are public Queen's pages. They are intentionally small, explicit, and
# rate-limited instead of crawling an entire domain on every request.
SOURCE_PAGES = (
    SourcePage(
        name="Job Bank — Queen's research postings",
        url="https://www.jobbank.gc.ca/jobsearch/jobsearch?d=50&mid=22403&searchstring=research",
        category="Research",
        fallback_title="Queen's research postings on Job Bank",
        fallback_description="Search current public research-related job postings from Queen's University.",
        fallback_tags=("Queen's", "Research", "Job Bank"),
        kind="jobbank",
        required_employer="Queen's University",
        posting_keyword="research",
    ),
    SourcePage(
        name="Job Bank — nearby internships",
        url="https://www.jobbank.gc.ca/jobsearch/jobsearch?d=150&mid=22403&searchstring=intern",
        category="Internship",
        fallback_title="Nearby internships on Job Bank",
        fallback_description="Search current public internship postings in the Kingston area and nearby Ontario communities.",
        fallback_tags=("Internship", "Job Bank", "Ontario"),
        kind="jobbank",
        posting_keyword="intern",
    ),
    SourcePage(
        name="Queen's Undergraduate Research",
        url="https://www.queensu.ca/research/students",
        category="Research",
        fallback_title="Queen's undergraduate research opportunities",
        fallback_description=(
            "Queen's lists undergraduate research programs, fellowships, awards, "
            "and conferences across faculties."
        ),
        fallback_tags=("Queen's", "Research", "Undergraduate"),
        section_titles=(
            "Undergraduate Student Summer Research Fellowships (USSRF)",
            "Undergraduate Student Research Awards (USRA)",
            "Inquiry@Queen's (I@Q) Undergraduate Research Conference",
            "Vice-Principal Research Undergraduate Prize",
            "Queen's Summer Undergraduate Research Growth Experience (Q-SURGE)",
            "Mitacs Globalink Research Internship (GRI)",
        ),
    ),
    SourcePage(
        name="Queen's Career Services",
        url="https://careers.queensu.ca/jobs-experience/available-jobs",
        category="Internship",
        fallback_title="Queen's Career Services student jobs",
        fallback_description=(
            "Career Services links Queen's students to internships, work-study, "
            "summer, part-time, and volunteer opportunities."
        ),
        fallback_tags=("Queen's", "Jobs", "Students"),
        section_titles=(
            "Internships (QUIP)",
            "Work Study and Part Time",
            "Summer Opportunities",
            "Volunteer Opportunities",
        ),
    ),
    SourcePage(
        name="Queen's Undergraduate Internship Program",
        url="https://careers.queensu.ca/jobs-experience/internships-quip",
        category="Internship",
        fallback_title="Queen's Undergraduate Internship Program (QUIP)",
        fallback_description=(
            "QUIP provides eligible Queen's students with 12–16 month paid "
            "internship opportunities and an active job board."
        ),
        fallback_tags=("Queen's", "QUIP", "Paid", "Internship"),
    ),
    SourcePage(
        name="Queen's Financial Aid and Awards",
        url="https://www.queensu.ca/registrar/financial-aid",
        category="Scholarship",
        fallback_title="Queen's financial aid, scholarships, and bursaries",
        fallback_description=(
            "Queen's Financial Aid and Awards lists current-student aid, "
            "scholarships, bursaries, awards, and work-study support."
        ),
        fallback_tags=("Queen's", "Scholarship", "Bursary", "Funding"),
        section_titles=(
            "Government Student Financial Aid",
            "Current Students",
            "Queen's General Bursary",
            "Work Study",
        ),
    ),
)


_cache: tuple[float, list[Opportunity]] | None = None
_cache_seconds = int(os.getenv("QSCOUT_OPPORTUNITY_CACHE_SECONDS", "900"))
_adzuna_app_id = os.getenv("ADZUNA_APP_ID", "").strip()
_adzuna_app_key = os.getenv("ADZUNA_APP_KEY", "").strip()
_adzuna_country = os.getenv("ADZUNA_COUNTRY", "ca").strip().lower()
_adzuna_location = os.getenv("ADZUNA_LOCATION", "Kingston").strip()
_adzuna_queries = tuple(
    query.strip()
    for query in os.getenv("ADZUNA_QUERIES", "research assistant,internship,student job").split(",")
    if query.strip()
)
_adzuna_results_per_page = min(max(int(os.getenv("ADZUNA_RESULTS_PER_PAGE", "10")), 1), 50)
_date_pattern = re.compile(
    r"(?:deadline|due|apply by|applications? close(?:s)?)\D{0,30}"
    r"(\d{1,2}\s+(?:January|February|March|April|May|June|July|August|"
    r"September|October|November|December)(?:\s+\d{4})?)",
    re.IGNORECASE,
)
_iso_date_pattern = re.compile(
    r"(?:advertised until|closing date|application deadline|deadline)\D{0,30}"
    r"(\d{4}-\d{2}-\d{2})",
    re.IGNORECASE,
)
_posted_date_pattern = re.compile(
    r"(?:date\s+posted|posted(?:\s+on)?|advertised(?:\s+on)?)\D{0,30}(\d{4}-\d{2}-\d{2})",
    re.IGNORECASE,
)


def _stable_id(title: str, source_url: str) -> str:
    return hashlib.sha1(f"{title}|{source_url}".encode(), usedforsecurity=False).hexdigest()[:16]


def _clean(text: str, limit: int = 480) -> str:
    value = " ".join(text.split())
    return value if len(value) <= limit else f"{value[: limit - 1].rstrip()}…"


def _find_section(heading: Tag) -> tuple[str, list[str]]:
    text: list[str] = []
    links: list[str] = []
    for link in heading.find_all("a", href=True):
        links.append(link["href"])
    container: Tag = heading
    if heading.parent and isinstance(heading.parent, Tag) and heading.parent.find(attrs={"aria-controls": True}):
        container = heading.parent
    for node in container.next_siblings:
        if isinstance(node, Tag) and node.name in {"h1", "h2", "h3", "h4"}:
            break
        if not isinstance(node, Tag):
            continue
        section_text = node.get_text(" ", strip=True)
        if section_text:
            text.append(section_text)
        for link in node.find_all("a", href=True):
            links.append(link["href"])
    return _clean(" ".join(text)), links


def _extract_date(text: str) -> date | None:
    iso_match = _iso_date_pattern.search(text)
    if iso_match:
        try:
            return date.fromisoformat(iso_match.group(1))
        except ValueError:
            pass
    match = _date_pattern.search(text)
    if not match:
        return None
    value = match.group(1)
    for fmt in ("%d %B %Y", "%d %B"):
        try:
            parsed = datetime.strptime(value, fmt)
            return parsed.date().replace(year=parsed.year if parsed.year != 1900 else date.today().year)
        except ValueError:
            continue
    return None


def _parse_datetime(value: object) -> datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _extract_posted_at(text: str) -> datetime | None:
    match = _posted_date_pattern.search(text)
    if not match:
        return None
    return _parse_datetime(f"{match.group(1)}T00:00:00+00:00")


def _matches(title: str, expected: str) -> bool:
    normalized_title = " ".join(title.lower().split())
    normalized_expected = " ".join(expected.lower().split())
    return normalized_title == normalized_expected or normalized_expected in normalized_title


def _opportunity(
    *,
    title: str,
    organization: str,
    source_url: str,
    category: str,
    description: str,
    tags: Iterable[str],
    deadline: date | None = None,
    posted_at: datetime | None = None,
    is_posting: bool = False,
) -> Opportunity:
    return Opportunity(
        id=_stable_id(title, source_url),
        title=title,
        organization=organization,
        source_url=source_url,
        deadline=deadline or _extract_date(description),
        posted_at=posted_at,
        category=category,
        description=description,
        tags=list(dict.fromkeys(tags)),
        last_checked=datetime.now(timezone.utc),
        is_posting=is_posting,
    )


def _parse_source(source: SourcePage, html: str) -> list[Opportunity]:
    soup = BeautifulSoup(html, "html.parser")
    found: list[Opportunity] = []

    if source.section_titles:
        headings = soup.find_all(["h3", "h4"])
        for expected in source.section_titles:
            heading = next((item for item in headings if _matches(item.get_text(" ", strip=True), expected)), None)
            if heading is None:
                continue
            title = heading.get_text(" ", strip=True)
            description, links = _find_section(heading)
            if "closed for" in description.lower() or "closed in" in description.lower():
                continue
            source_url = urljoin(source.url, links[0]) if links else source.url
            found.append(
                _opportunity(
                    title=title,
                    organization=source.name,
                    source_url=source_url,
                    category=source.category,
                    description=description or source.fallback_description,
                    tags=(*source.fallback_tags, source.category),
                )
            )

    if found:
        return found

    page_text = _clean(soup.get_text(" ", strip=True))
    return [
        _opportunity(
            title=source.fallback_title,
            organization=source.name,
            source_url=source.url,
            category=source.category,
            description=page_text or source.fallback_description,
            tags=source.fallback_tags,
        )
    ]


def _jobbank_url(source_url: str, href: str) -> str:
    """Remove the per-session id so saved links remain usable after the request."""
    normalized = urljoin(source_url, href)
    return re.sub(r";jsessionid=[^?]+", "", normalized)


def _jobbank_results(source: SourcePage, html: str) -> list[tuple[str, str, str]]:
    soup = BeautifulSoup(html, "html.parser")
    results: list[tuple[str, str, str]] = []
    for article in soup.find_all("article"):
        text = _clean(article.get_text(" ", strip=True), limit=1200)
        if source.required_employer and source.required_employer.lower() not in text.lower():
            continue
        link = article.find("a", href=lambda href: href and "/jobsearch/jobposting/" in href)
        if not link:
            continue
        title_node = article.select_one(".noctitle") or link.find("h3") or link
        title = " ".join(title_node.get_text(" ", strip=True).split())
        if source.posting_keyword and source.posting_keyword.lower() not in title.lower():
            continue
        results.append((title, _jobbank_url(source.url, link["href"]), text))
    return results[:10]


def _jobbank_employer(result_text: str) -> str:
    match = re.search(r"\b20\d{2}\s+(.+?)\s+Location\b", result_text)
    return match.group(1).strip() if match else "Job Bank employer"


async def _fetch_jobbank_detail(
    client: httpx.AsyncClient,
    source: SourcePage,
    title: str,
    source_url: str,
    result_text: str,
) -> Opportunity:
    description = result_text
    deadline: date | None = None
    posted_at = _extract_posted_at(result_text)
    try:
        response = await client.get(source_url)
        response.raise_for_status()
        soup = BeautifulSoup(response.text, "html.parser")
        page_text = " ".join(soup.get_text(" ", strip=True).split())
        deadline = _extract_date(page_text)
        posted_at = posted_at or _extract_posted_at(page_text)
        if "Job details" in page_text:
            description = page_text.split("Job details", 1)[1].split("Who can apply", 1)[0]
        description = _clean(description)
    except httpx.HTTPError:
        pass
    return _opportunity(
        title=title,
        organization=_jobbank_employer(result_text),
        source_url=source_url,
        category=source.category,
        description=description,
        tags=("Job Bank", source.category),
        deadline=deadline,
        posted_at=posted_at,
        is_posting=True,
    )


async def _fetch_jobbank_source(client: httpx.AsyncClient, source: SourcePage, html: str) -> list[Opportunity]:
    results = _jobbank_results(source, html)
    if not results:
        return []
    return list(await asyncio.gather(*(_fetch_jobbank_detail(client, source, *result) for result in results)))


def _adzuna_category(query: str) -> str:
    value = query.lower()
    if "research" in value:
        return "Research"
    if "intern" in value or "student" in value:
        return "Internship"
    return "Opportunity"


def _adzuna_description(job: dict[str, object]) -> str:
    raw_description = str(job.get("description") or "Open the Adzuna posting for the full description.")
    return _clean(BeautifulSoup(raw_description, "html.parser").get_text(" ", strip=True))


def _adzuna_company(job: dict[str, object]) -> str:
    company = job.get("company")
    if isinstance(company, dict):
        return str(company.get("display_name") or "Adzuna employer")
    return "Adzuna employer"


async def _fetch_adzuna_query(client: httpx.AsyncClient, query: str) -> list[Opportunity]:
    if not _adzuna_app_id or not _adzuna_app_key:
        return []
    endpoint = f"https://api.adzuna.com/v1/api/jobs/{_adzuna_country}/search/1"
    params = {
        "app_id": _adzuna_app_id,
        "app_key": _adzuna_app_key,
        "results_per_page": _adzuna_results_per_page,
        "what": query,
        "where": _adzuna_location,
        "sort_by": "date",
        "max_days_old": 30,
        "content-type": "application/json",
    }
    try:
        response = await client.get(endpoint, params=params)
        response.raise_for_status()
        payload = response.json()
    except (httpx.HTTPError, ValueError):
        return []
    if not isinstance(payload, dict) or not isinstance(payload.get("results"), list):
        return []

    category = _adzuna_category(query)
    postings: list[Opportunity] = []
    for raw_job in payload["results"]:
        if not isinstance(raw_job, dict):
            continue
        redirect_url = raw_job.get("redirect_url")
        title = raw_job.get("title")
        if not isinstance(redirect_url, str) or not redirect_url.startswith(("http://", "https://")):
            continue
        if not isinstance(title, str) or not title.strip():
            continue
        location = raw_job.get("location")
        location_name = ""
        if isinstance(location, dict):
            location_name = str(location.get("display_name") or "")
        tags = ["Adzuna", category]
        if location_name:
            tags.append(location_name)
        postings.append(
            _opportunity(
                title=title.strip(),
                organization=_adzuna_company(raw_job),
                source_url=redirect_url,
                category=category,
                description=_adzuna_description(raw_job),
                tags=tags,
                posted_at=_parse_datetime(raw_job.get("created")),
                is_posting=True,
            )
        )
    return postings


async def _fetch_adzuna(client: httpx.AsyncClient) -> list[Opportunity]:
    if not _adzuna_app_id or not _adzuna_app_key or not _adzuna_queries:
        return []
    batches = await asyncio.gather(*(_fetch_adzuna_query(client, query) for query in _adzuna_queries))
    return [item for batch in batches for item in batch]


async def _fetch_source(client: httpx.AsyncClient, source: SourcePage) -> list[Opportunity]:
    try:
        response = await client.get(source.url)
        response.raise_for_status()
        if source.kind == "jobbank":
            return await _fetch_jobbank_source(client, source, response.text)
        return _parse_source(source, response.text)
    except (httpx.HTTPError, ValueError):
        # A single source going offline should not hide opportunities from the
        # other public sources. The fallback still points users to the official page.
        return [
            _opportunity(
                title=source.fallback_title,
                organization=source.name,
                source_url=source.url,
                category=source.category,
                description=source.fallback_description,
                tags=source.fallback_tags,
            )
        ]


async def collect_opportunities() -> list[Opportunity]:
    headers = {"User-Agent": "QScout/0.2 (+https://localhost:3000)"}
    timeout = httpx.Timeout(15.0, connect=8.0)
    async with httpx.AsyncClient(headers=headers, timeout=timeout, follow_redirects=True) as client:
        batches = await asyncio.gather(
            *(_fetch_source(client, source) for source in SOURCE_PAGES),
            _fetch_adzuna(client),
        )
    deduped: dict[str, Opportunity] = {}
    for batch in batches:
        for item in batch:
            if item.deadline and item.deadline < date.today():
                continue
            deduped[item.id] = item
    # The dashboard is a posting feed, not a directory of source websites.
    # Keep source pages discoverable through /sources, but never present them
    # as opportunities when they do not identify an individual role.
    postings = [item for item in deduped.values() if item.is_posting]
    return sorted(postings, key=lambda item: item.deadline or date.max)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/sources")
def sources() -> list[dict[str, str]]:
    configured_sources = [{"name": source.name, "url": source.url, "kind": source.kind} for source in SOURCE_PAGES]
    if _adzuna_app_id and _adzuna_app_key:
        configured_sources.append(
            {
                "name": "Adzuna job listings",
                "url": "https://developer.adzuna.com/docs/search",
                "kind": "adzuna",
            }
        )
    return configured_sources


@app.get("/opportunities", response_model=list[Opportunity])
async def list_opportunities() -> list[Opportunity]:
    global _cache
    now = time.monotonic()
    if _cache and now - _cache[0] < _cache_seconds:
        return _cache[1]
    items = await collect_opportunities()
    _cache = (now, items)
    return items


@app.post("/opportunities", status_code=201)
def create_opportunity(opportunity: Opportunity) -> Opportunity:
    """Temporary ingestion endpoint; persistence to Supabase comes next."""
    if not opportunity.id:
        opportunity.id = _stable_id(opportunity.title, str(opportunity.source_url))
    return opportunity
