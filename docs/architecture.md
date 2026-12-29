# Architecture

```mermaid
flowchart LR
  Visitor --> WAF[Cloudflare WAF]
  WAF --> Guard{WP Edge Guard}
  Guard -->|checked| Store[(WooCommerce)]
  Guard -->|stopped| Reply[Reply with a reference]
  Guard -.->|who is this?| Store
```

The firewall comes first. It stops bots, countries and bad addresses without using the Worker quota. The Worker checks
what the firewall cannot see on the Free plan: the content of forms. [Firewall and Worker](firewall.md) lists who does
what.

## The path of a request

1. **Settings.** `engine/site.js` finds the entry of the store in `SITES` and prepares its rules once.
2. **Facts.** `request/visit.js` describes the request in the words that rules use, and `request/body.js` reads the
   form.
3. **Rules.** `engine/inspect.js` runs the rules. Limits and the question to WordPress come last, because they cost
   most.
4. **Result.** The request goes on unchanged, or `response/deny.js` answers.

## Decisions

**Read forms exactly like PHP.** An attack works only when WordPress sees it, so this Worker must see the same. Field
names follow the rules of PHP: `rest.route`, `rest[route` and `rest_route%00x` all become `rest_route`. Forms with files
are accepted only in the layout that browsers send, because PHP reads other layouts in surprising ways.

**Check every request the same way.** A page view looks harmless, but plugins also read cookies and headers. A shortcut
for page views would be a way around the check, so the check itself is made cheap:

- **Search once.** The path, all fields and all headers are joined into one text, and each pattern for attack text runs
  once over it. Only when something matches do the rules look at single fields, and then a match must be inside of one
  field.
- **Remember what is clean.** A browser sends nearly the same headers with every request. A value that was searched
  before is not searched again.
- **Ask only when needed.** Most rules want a field with a certain name, so the fields have an index by name. Facts such
  as the kind of an order are worked out when a rule asks for them.

**Fail open.** A mistake in the settings, an error in the code or an empty quota lets requests pass. A shop that cannot
sell is worse than a missing extra layer. Every such error is in the log.

**Ask WordPress who is staff.** Staff may save HTML that would be an attack from anyone else. The name of a login cookie
can be faked, so the Worker asks WordPress, and only when a rule matches or a request is large. An open page of wp-admin
is an answer too, so staff who work there cause no questions. A yes is remembered for an hour under a fingerprint of the
login, never the login itself. WordPress still checks the login of every request.

What shows a member of staff depends on the site. WooCommerce keeps customers out of wp-admin, so there an open page is
enough. On a site without it, every member has a profile and a start page in wp-admin. There the Worker asks for the list
of posts, which opens only for people who may write.

Staff who follow a link from a mail or another site are treated like everyone else, because the link may carry an attack
that uses their login. Only the login itself still counts, so a bookmark of a page in wp-admin opens as usual.

**Open only what visitors use.** A list of known holes is always too short. The pages of a store use only a few of the
many doors that WordPress and its plugins open. The Worker keeps a list of these few, and the others are for staff. A site
with few forms can name them as well. Then a form that no page has never reaches WordPress.

**Never lose a payment.** In results from a payment gateway, HTML is only recorded. A result with a doubtful sender is
checked with a question to WooCommerce, and without an answer it passes. The work goes on when the gateway hangs up
early.

**Tell the visitor little, the owner everything.** The reply says what to do and shows a reference. The name of the rule
is only in the log. The log names the field but never its content, so it holds no personal data.

**Answer where the visitor looks.** The checkout shows the reply above its form. The cart saves a new quantity in the
background and hides every error, so the Worker sends the page of the cart again, unchanged, with the reply on top.

**Tell crawlers what is worth a visit.** Crawlers open every combination of filters and sort orders, and each one is a
slow page with products that they already know. The Worker adds lines to `robots.txt` that ask them not to. The same file
says that AI may use the texts for answers, but not for training.

**Start warm.** Code and patterns are slow the first times they run, and a request on the Free plan may use only 10 ms.
So `engine/warm-up.js` checks some sample visits when the Worker starts, where 1 second is allowed. Some samples are in
Thai, because patterns are compiled a second time for text that is not Latin.

**Stay small.** There are no runtime dependencies. File contents are skipped, not read: the search for the end of a file
jumps ahead many bytes at a time. The same bytes are then sent on, without a copy.
