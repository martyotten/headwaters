# Headwaters on Azure

How the site is hosted on Azure, and how to build it from nothing with the
scripts in this repo. Everything uses free tiers; the expected bill is $0.

## The pieces

| Piece | What it is | Defined in |
| --- | --- | --- |
| Resource group `rg-headwaters` | A folder for every Headwaters resource. Delete it and everything inside goes. | `scripts/azure/02-bootstrap.sh` |
| Static Web App `swa-headwaters` (Free plan) | Hosts the pages worldwide with free HTTPS; later also runs the form and CRM functions. | `infra/main.bicep` |
| Budget `headwaters-monthly` | Emails you when the subscription spends its first cent. Warns only; never stops anything. | `infra/budget.bicep` |
| Function `/api/contact` | Receives the contact form and saves the lead to the CRM with a 7-day follow-up. | `api/` |
| App settings | The function's private settings (Supabase URL, secret key, owner id), stored encrypted in Azure. | `scripts/azure/05-app-settings.sh` |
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
scripts/azure/02-bootstrap.sh              # resource group + $1 budget alert
scripts/azure/03-deploy.sh --preview       # what WOULD change (changes nothing)
scripts/azure/03-deploy.sh --apply         # create the Static Web App
scripts/azure/04-connect-github.sh         # give GitHub Actions the deploy token
scripts/azure/05-app-settings.sh           # the contact form's CRM settings (asks for each)
```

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
4. `api/src/lib/crm-supabase.js` finds or creates the contact, logs the
   message, and adds a follow-up due in 7 days.
5. If anything fails, the visitor is asked to email instead, so no lead
   disappears silently.

Function logs: the Azure portal > swa-headwaters > Functions shows the function;
detailed logs need Application Insights, which isn't set up yet.

## Useful commands

```bash
az group list -o table                                          # resource groups
az resource list -g rg-headwaters -o table                      # what's inside
az staticwebapp show -n swa-headwaters -g rg-headwaters -o table
az consumption budget list -o table                             # your budget
az staticwebapp appsettings list -n swa-headwaters -g rg-headwaters --query 'properties | keys(@)'   # setting names only
```

## Still to come

- Then: the custom domain headwatersadvisorymn.com (DNS changes are made by hand, with your OK).
- Phase 3: the CRM moves to Cosmos DB with Microsoft sign-in.
