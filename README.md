# QScout

QScout gives Queen’s students a focused, personalized feed of campus opportunities: research roles, funding, internships, competitions, and more.

## Run the frontend

```bash
npm install
npm run dev
```

Open http://localhost:3000.

The dashboard calls the API at `http://localhost:8000` when it is available. You can override that with `NEXT_PUBLIC_QSCOUT_API_URL` in `.env.local`.

## Run the API

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

The API is then available at http://localhost:8000 and its interactive documentation at `/docs`.

### Add Adzuna listings

Create an Adzuna developer account, register an application, and copy its `app_id` and `app_key` into the backend environment. The collector skips Adzuna automatically until both values are present.

```bash
export ADZUNA_APP_ID="your-app-id"
export ADZUNA_APP_KEY="your-app-key"
export ADZUNA_COUNTRY="ca"
export ADZUNA_LOCATION="Kingston"
export ADZUNA_QUERIES="research assistant,internship,student job"
uvicorn app.main:app --reload
```

You can also put these values in the project environment file using the names in `.env.example`. Adzuna postings are normalized into QScout records and linked back to the original listing.

## Live opportunity sources

The collector checks a small, explicit list of public sources. The dashboard feed contains only individual Job Bank postings (including current Queen's research roles and nearby internships); source pages remain available from `/sources` for future adapters but are never shown as if they were postings. Results are cached by the API for 15 minutes and each card links back to the original posting.

Some Queen's student jobs live behind the authenticated MyCareer portal. QScout cannot collect those private listings without an approved integration or the student’s own authorized access, so the public Job Bank and faculty pages are used for the first posting-level version.

Start both processes while developing:

```bash
# terminal 1
npm run dev

# terminal 2
cd backend
source .venv/bin/activate
uvicorn app.main:app --reload
```

LinkedIn and Indeed should not be scraped with browser automation. Their listings require an approved API, partner feed, or a licensed job-data provider. We can add one of those integrations after the Queen's sources are stable.

## First setup milestones

1. Create a Supabase project, add values to `.env.local`, then run `supabase/schema.sql` in the SQL editor.
2. With custom SMTP disabled, Supabase uses its default **Confirm signup** email template. New users click the confirmation link in that email and return to QScout automatically.
3. Existing users sign in with email and password. Six-digit codes can be enabled later by adding custom SMTP and changing the template.
4. Use the Responses API to normalize collected pages into validated opportunity records.
5. Persist normalized records in Supabase and schedule collection daily.
6. Send the weekly digest with Resend.
