# WP Edge Guard

[![CI](https://github.com/helloton/wp-edge-guard/actions/workflows/ci.yml/badge.svg)](https://github.com/helloton/wp-edge-guard/actions/workflows/ci.yml)

A Cloudflare Worker that stops dangerous requests before they reach WordPress, and abnormal orders before they reach
WooCommerce. One Worker protects every site in a Cloudflare account, and it is built to fit the Workers Free plan.

## What it does

The Cloudflare WAF sees addresses and headers. This Worker also reads what is inside a form, so it can stop:

| Kind              | Examples                                                                                |
| ----------------- | --------------------------------------------------------------------------------------- |
| Plugin exploits   | Known holes in WordPress, Avada Builder, Popup Builder, CFDB7, Post SMTP and others     |
| Unknown holes     | Every background request and part of the REST API that the pages of a site do not use   |
| Permission tricks | REST API through a form, pages of wp-admin on the store, sign-up as administrator       |
| Forged payments   | Results of 2C2P that would cancel an order or show its secret key                       |
| Attack text       | Script and SQL injection, path traversal, PHP code, serialized objects, also in headers |
| Uploads           | Files that can run on the server, file types that the store does not want               |
| Abnormal orders   | Orders that skip the checkout page, wrong quantities, links in names                    |
| Floods            | Too many orders or forms per minute from one visitor                                    |

It also asks crawlers in `robots.txt` to leave out endless filter pages, which saves quota and work for the web server.

A site without WooCommerce, such as a blog or the site of a company, is protected the same way. It can also name its
forms, so that no other form reaches WordPress.

Customers, search engines, payment gateways and store staff are not affected. When the Worker fails or the daily quota
runs out, requests go straight to the store.

## Quick start

```bash
npm install
npm test        # all tests in the real Workers runtime, on all CPU cores, fails below 100% coverage
npm run lint    # code style
npm run dev     # local preview
```

Every push to `main` is tested and deployed by Cloudflare. See [Operations](docs/operations.md).

## Documentation

- [Configuration](docs/configuration.md): add a store, all settings, routes and quota
- [Firewall and Worker](docs/firewall.md): who checks what, and what happens when the daily quota is used up
- [Rules](docs/rules.md): the built-in rules and how to write your own
- [Architecture](docs/architecture.md): how a request is checked, and why it is built this way
- [Operations](docs/operations.md): deployment, logs, false alarms, rollback

## Project structure

```text
src/
  index.js            Entry point: checks a request, then forwards or answers it, and writes the log
  config/             Default settings, rules, known holes, attack text, messages, orders, and what visitors use
  engine/             Rule language, settings per store, and the loop that runs the rules
  request/            Reads forms, JSON and uploads the way PHP does
  checks/             Attack text, unused doors, payment results, limits per minute, and store staff
  response/           The reply that a visitor gets, and the lines for robots.txt
test/                 One file per topic, with a stand-in for WordPress in test/support
docs/                 Guides
wrangler.jsonc        Worker configuration
```
