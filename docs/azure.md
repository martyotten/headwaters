# Headwaters on Azure

How the site is hosted on Azure, and how to build it from nothing with the
scripts in this repo. Everything uses free tiers; the expected bill is $0.

## The pieces

| Piece | What it is | Defined in |
| --- | --- | --- |
| Resource group `rg-headwaters` | A folder for every Headwaters resource. Delete it and everything inside goes. | `scripts/azure/02-bootstrap.sh` |
| Static Web App `swa-headwaters` (Free plan) | Hosts the pages worldwide with free HTTPS; later also runs the form and CRM functions. | `infra/main.bicep` |
| Budget `headwaters-monthly` | Emails you when the subscription spends its first cent. Warns only; never stops anything. | `infra/budget.bicep` |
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

## Useful commands

```bash
az group list -o table                                          # resource groups
az resource list -g rg-headwaters -o table                      # what's inside
az staticwebapp show -n swa-headwaters -g rg-headwaters -o table
az consumption budget list -o table                             # your budget
```

## Still to come

- Phase 2: the contact form moves from Netlify Forms to an `/api/contact` function.
- Then: the custom domain headwatersadvisorymn.com (DNS changes are made by hand, with your OK).
- Phase 3: the CRM moves to Cosmos DB with Microsoft sign-in.
