# Operations

## Deployment

Cloudflare builds the `main` branch after every push. When a test fails or coverage is below 100%, the current version
stays online.

| Setting in **Settings > Builds** | Value                               |
| -------------------------------- | ----------------------------------- |
| Git repository                   | `helloton/woocommerce-guard-worker` |
| Production branch                | `main`                              |
| Build command                    | `npm test`                          |
| Deploy command                   | `npx wrangler deploy`               |
| Preview builds                   | Off                                 |

GitHub Actions runs the same tests and the code style check, also for pull requests.

Routes and the `SITES` variable are set in the dashboard, not in this repository. A deployment does not change them.

## Read the log

Open the Worker in the Cloudflare dashboard, then **Observability**. Each stopped request has one entry:

```json
{
  "guard": "blocked",
  "rule": "order-session",
  "field": null,
  "action": "checkout",
  "host": "www.example.com",
  "path": "/",
  "country": "TH",
  "ray": "8f0c1d2e3f4a5b6c-BKK"
}
```

- `guard` is `blocked`, `would-block` (log mode), `error` (the Worker failed and let the request pass) or `settings`
  (a name in `SITES` does not exist).
- Visitors see `Ref: 8f0c1d2e3f4a5b6c`. Search for it to find the entry.

## A real customer was stopped

1. Find the entry with the reference, and note `rule` and `field`.
2. Make the rule record only, for this store, in the `SITES` variable. This takes effect in seconds:

   ```json
   { "example.com": { "mode": "block", "rules": { "order-field": { "mode": "log" } } } }
   ```

3. Fix the rule in `src/config/rules.js`, add the request as a test in `test/customers.test.js`, and remove the change.

To stop all checks for a store at once, set its `mode` to `"off"`.

## Undo a deployment

In the dashboard, open **Deployments**, choose the previous version and select **Rollback**. Then revert the commit on
`main`, so that the next build does not bring the problem back.

## Update dependencies

All dependencies are tools for development. Nothing from npm runs in the Worker.

1. Change the versions in `package.json`.
2. Run `npm install`, or run the workflow **Update lock file** on GitHub.
3. Run `npm test`.
