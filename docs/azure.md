# Headwaters on Azure

How the site is hosted on Azure, and how to build it from nothing with the
scripts in this repo. Everything uses free tiers; the expected bill is $0.

## The pieces

| Piece | What it is | Defined in |
| --- | --- | --- |
| Resource group `rg-headwaters` | A folder for every Headwaters resource. Delete it and everything inside goes. | `scripts/azure/02-bootstrap.sh` |
| Static Web App `swa-headwaters` (Free plan) | Hosts the pages worldwide with free HTTPS; later also runs the form and CRM functions. | `infra/main.bicep` |
| Budget `headwaters-monthly` | $2 a month; emails you if actual spend passes $1. Warns only; never stops anything. | `infra/budget.bicep` |
| Cosmos DB `cosmos-headwaters-…` (free tier) | The CRM's database: contacts, follow-ups, actions, resumes, applications, application events. Capped at the free 1,000 RU/s. | `infra/database.bicep` |
| Function `/api/contact` | Receives the contact form and saves the lead to the CRM with a 7-day follow-up. | `api/src/lib/contact.js` |
| Function `/api/assessment` | Receives an AI readiness assessment when a visitor asks for the full report, re-scores the answers, and saves the lead to the CRM (tag "AI assessment") with a 3-day follow-up. | `api/src/lib/assessment.js`, model in `api/src/lib/assessment-model.js` (the root `assessment-model.js` is a link to it, copied into the site by `scripts/build-site.sh`) |
| Function `/api/crm/...` | The CRM page's API. Only the `owner` role gets in. | `api/src/lib/crm-api.js` |
| App settings | The functions' private settings (database address and key, owner email), stored encrypted in Azure. | `scripts/azure/05-app-settings.sh` |
| Sign-in | Microsoft sign-in built into Static Web Apps; the `owner` role is given by invitation. | `staticwebapp.config.json`, `scripts/azure/06-invite-owner.sh` |
| GitHub Actions workflow | Runs the tests, builds `dist/`, deploys it. Pull requests get a preview site. | `.github/workflows/azure-static-web-apps.yml` |
| `staticwebapp.config.json` | Routes and response headers (Azure's version of Netlify's `_headers`). | repo root |

**Bicep** files describe *what* should exist. Azure compares that with what
does exist and changes only the difference, so running a deploy twice is safe.
The **scripts** are the `az` commands that apply them, in order.

## Build it from nothing

You need the [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli)
and the [GitHub CLI](https://cli.github.com). Run everything from the repo root.

```bash
az login                                   # opens a browser to sign in
scripts/azure/01-check-login.sh            # right subscription? tools installed?
scripts/azure/02-bootstrap.sh              # resource group + $2 budget alert
scripts/azure/03-deploy.sh --preview       # what WOULD change (changes nothing)
scripts/azure/03-deploy.sh --apply         # create the Static Web App and the database
scripts/azure/04-connect-github.sh         # give GitHub Actions the deploy token
scripts/azure/05-app-settings.sh           # connect the functions to the database
scripts/azure/06-invite-owner.sh           # give your Microsoft account the owner role
scripts/azure/07-copy-from-supabase.sh     # one time: copy the old CRM data over (optional)
scripts/azure/08-custom-domain.sh          # put the site on the domain and www
```

The domain's DNS stays at Netlify, where it was bought, along with the
Microsoft 365 email records. Step 8 prints what to enter in Netlify's DNS panel:
two `_dnsauth` TXT records first (Azure then marks the names Ready and issues
HTTPS), then an ALIAS for the bare domain and a CNAME for `www`, both pointing
at the site's `*.azurestaticapps.net` address. Remove the domain from the old
Netlify site before adding those two, or Netlify puts its own records back.

The next push to `main` (or a re-run of the latest "Deploy to Azure" workflow)
publishes the site at the `*.azurestaticapps.net` address that step 4 prints.

### Reading the preview

`03-deploy.sh --preview` runs `az deployment group what-if`. Each resource gets a
symbol: `+` create, `~` modify, `-` delete, `=` unchanged. Nothing changes until
you run `--apply`.

### Starting over

`scripts/azure/99-teardown.sh` deletes the resource group (it asks you to type
its name first). Run steps 2 to 4 again to rebuild. The budget is on the
subscription and survives.

## How the contact form works

1. The visitor submits the form. `site.js` sends it to `/api/contact` in the
   background (without JavaScript, the browser posts it and is redirected back).
2. Static Web Apps runs the function in `api/src/functions/contact.js`. Azure
   installs its packages from `api/package.json` during the deploy.
3. `api/src/lib/contact.js` checks it: the hidden `bot-field` catches bots,
   then required fields, lengths and the email format.
4. `api/src/lib/crm-leads.js` finds or creates the contact in Cosmos DB, logs
   the message, and adds a follow-up due in 7 days, all under the owner
   named by `CRM_OWNER_EMAIL`.
5. If anything fails, the visitor is asked to email instead, so no lead
   disappears silently.

Function logs: the Azure portal > swa-headwaters > Functions shows the function;
detailed logs need Application Insights, which isn't set up yet.

## How the CRM works

- **Sign-in.** `/crm` and `/api/crm/*` require the `owner` role
  (`staticwebapp.config.json`). Signed-out visitors are sent to Microsoft
  sign-in; signed-in accounts without the role get a "private" page. GitHub
  sign-in is switched off. The role comes from an invitation (script 06).
- **API.** The page calls `/api/crm/{collection}` and `/api/crm/{collection}/{id}`
  (`api/src/lib/crm-api.js`). Each call checks the role again, validates the
  fields against `api/src/lib/crm-schema.js`, and files every record under the
  owner's email, which is also its Cosmos DB partition key.
- **Page.** `crm/db.js` is a small client for that API. The page itself
  (`crm/app.js`) is unchanged from the Supabase days apart from sign-in.
- **Database.** One Cosmos DB database, `crm`, with a container per kind of
  record. The 1,000 RU/s are shared by all six containers and capped there, so
  it can't grow into a bill.

## Useful commands

```bash
az group list -o table                                          # resource groups
az resource list -g rg-headwaters -o table                      # what's inside
az staticwebapp show -n swa-headwaters -g rg-headwaters -o table
az consumption budget list -o table                             # your budget
az staticwebapp appsettings list -n swa-headwaters -g rg-headwaters --query 'properties | keys(@)'   # setting names only
```

## Still to come

- Retiring the old Netlify site and Supabase project once the domain is on Azure.

Note (2026-12-19): the Netlify project was unlinked from this GitHub repo, so
Netlify no longer builds or comments on pull requests. Netlify still holds the
domain's DNS and mail records; leave those in place until they are moved.
