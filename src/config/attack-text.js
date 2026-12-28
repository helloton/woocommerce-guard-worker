/**
 * Text that customers never write. Each group is a rule of its own, see rules.js.
 * The search also runs on the text without comments, so a pattern needs no place for them.
 * Many values are searched at once, one per line. So a pattern may not use ^ or $ for the start or end of a value.
 */
export const ATTACK_TEXT = {
  'script-injection': [
    /<\s{0,20}\/?\s{0,20}(script|iframe|object|embed)\b|<\/?(svg|math|link|meta|base|form|style)\b|<!(doctype|entity)\b/i, // tags that run or load code
    /<[a-z][^<>]*[\s"'/]on[a-z]{3,50}\s*=/i, // <img onerror=
    /<\s+[a-z][^<>]*[\s"'/](id|class|href|src|name|style)\s*=/i, // < area id= becomes a tag in WordPress: CVE-2026-64638
    /\bon(abort|activate|after|animation|appinst|aria|auto|auxclick|before|begin|blur|bounce|cancel|canplay|cell|change|click|close|command|content|context|control|copy|cue|cut|data|dblclick|deactiv|device|drag|drop|duration|emptied|encrypt|end|error|filter|finish|focus|form|fullscreen|gamepad|gesture|gotpointer|hash|help|input|interest|invalid|key|language|layout|load|lose|lost|media|message|mouse|move|moz|offline|online|orientation|outofsync|page(hide|reveal|show|swap)|paste|pause|play|pointer|popstate|progress|prompt|property|rate|readystate|redo|rejection|repeat|reset|resize|resume|reverse|row|scroll|search|security|seek|select|show|slot|stalled|start|stop|storage|submit|suspend|sync?rest|time(error|update)|toggle|touch|track|transition|undo|unhandled|unload|urlflip|userprox|volume|waiting|webkit|wheel|zoom)[a-z]{0,40}\s*=/i, // " onfocus= breaks out of a tag
    /\b(j[\t\r\n]*a[\t\r\n]*v[\t\r\n]*a|v[\t\r\n]*b)[\t\r\n]*s[\t\r\n]*c[\t\r\n]*r[\t\r\n]*i[\t\r\n]*p[\t\r\n]*t\s*:|\bdata:\s*(text\/(html|xml|javascript)|application\/|image\/svg)/i, // javascript:
    /\balert\(\s*[\w'"`/]|\bdocument\.(cookie|domain|location|write)\b|\bstring\.fromcharcode\b/i,
    /['"`][\s)}\]]*[-+*;,/|&]{1,3}\s*(confirm|prompt|eval)\(\s*['"`\d/]/i, // '-confirm(1)-' breaks out of a script
  ],
  'sql-injection': [
    /(\b|\d)union[\s(]+((all|distinct)[\s(]+)?select\b/i, // union select
    /\(\s*select\s*(\*|\(|@@|0x|null\b|\d+\s*(,|from\b|where\b|--|#|limit\b)|[\w.`]+\s*\()/i, // (select ...
    /\b(from|into|update|join|table)(\s*\{\s*\w+)?[\s(`]+\w[\w.`]{0,140}_(users|usermeta|options|posts|postmeta)\b/i, // from wp_users
    /\b(sleep|benchmark|pg_sleep)\(\s*([\d(.@~+-]|if\b|case\b|select\b)/i, // sleep(5)
    /\b(and|or|xor|select|if|then|else)\b[\s(]*(sleep|benchmark)\s+\(\s*[\d.]+\s*[),]/i, // and sleep (5)
    /\b(database|schema|version|(current_|session_|system_)?user)\s*\(\s*\)|@@(version|hostname|datadir|basedir|global)\b/i,
    /\b(extractvalue|updatexml|load_file|[lr]pad)\s*\(/i,
    /\binformation_schema\b|\binto\s+(out|dump)file\b|\bwaitfor\s+delay\b|;\s*(drop|truncate)\s+table\b|\border\s+by\s+\d+(--|#)/i,
    /['"`][\s)]*(\b(or|and)\b|\|\||&&)[\s(]*(not\b[\s(]*)?(?<quote>['"`]?)(?<word>\w+(\(\d*\))?)\k<quote>\s*(=|like\b)\s*\k<quote>?\k<word>(?!\w)/i, // ' or 'a'='a
    /(\b(or|and|where|having)\b|\|\||&&)[\s(]*(not\b[\s(]*)?(?<number>\d+)\s*=\s*\k<number>\b/i, // or 1=1
    /(\b(or|and)\b|\|\||&&)[\s(]*(''|""|``)\s*(=|like\b)\s*['"`]/i, // or ''='
    /['"`][\s)]*(\b(or|and|order\s+by|group\s+by|having|limit)\b|\|\||&&)[\s\d(),.=<>!]*(\d|\)|true|false|null)(--|#|\s+--\s*[+-])/i, // ' or true--
  ],
  'path-traversal': [
    /(^|[/\\=\s"'])\.\.[/\\]|(\.{4}[/\\]{2}){2}/, // ../ and ....//....//
    /\betc[/\\]{1,3}(passwd|shadow|hosts)\b|\/proc\/(self|\d+)\/|\/var\/(lib|log|www)\//i,
    /\bwp-config\b|\.(htaccess|htpasswd|bash_history)\b/i,
    /\b(php|phar|zip|zlib|bzip2|data|expect|glob|file|gopher|dict|ssh2|ldap):\/\/|\bdata:\s*text\/plain\b/i,
  ],
  'internal-address': [
    // Where a cloud server shows its own keys, also written as a number or as IPv6
    /\b169\.254\.169\.254\b|\/\/\[?(::ffff:)?(a9fe:a9fe|0xa9fea9fe|2852039166|0251\.0376|fd00:ec2|metadata\.google)/i,
  ],
  'php-code': [
    /<\?(php|=)/i,
    /<!--\s*(mfunc|mclude|dynamic-cached-content)\b/i, // W3 Total Cache and WP Super Cache run the code in it: CVE-2025-9501
    /\b(eval|assert|shell_exec|passthru|proc_open|call_user_func(_array)?|create_function|file_put_contents|base64_decode|gzinflate|str_rot13|phpinfo)\s*\(/i,
    /\b(system|exec|popen)\(\s*(['"]|\$[a-z_{]|(chr|hex2bin|implode|strrev|urldecode|current|end|next|pos|reset|array_\w+|get\w+)\s*\()/i, // system('id')
    /\b(system|exec|popen)\s+\(\s*(\$[a-z_{]|(?<quote>['"])[^'"]{0,200}\k<quote>\s*\)\s*;)/i, // system ('id');
    /\b(curl|wget)\s+(-[\w-]+\s+){0,5}['"]?(https?|ftp):\/\/|\/dev\/tcp\/|\/bin\/\w*sh\b|\bbash\s+-[ci]\b/i, // commands of the server
  ],
  'shortcode-injection': [
    // Many plugins have run [name id="1"] or [acf field=x] for anyone who sends it, Avada too: CVE-2024-13345, CVE-2024-13346
    /\[[a-z][\w-]{1,60}\s[^[\]]{0,300}=\s{0,9}["']/i,
    /\[(?=\w*_|(acf|products?|wpcode|gallery|embed)\s)\w+\s+[\w-]+\s*=/i,
    // In Avada {action_hook,...} runs a function and {user_meta,...} shows private data: CVE-2026-97670, CVE-2026-97471
    /\{\s*(action(_hook)?|shortcode|user(_meta)?|post_custom_field|acf_\w+|woo_order_\w+)\s*,/i,
    /render_logics/i, // Avada
  ],
  'formula-injection': [
    // Staff open the entries of a form in Excel or Google Sheets, which run a formula: CVE-2018-9035
    /\|\s*'[^'\n]*'\s*!/, // =cmd|' /C calc'!A0
    /\b(webservice|filterxml|import(xml|data|html|feed|range))\s*\(|[=+@-]\s*(hyperlink|dde)\s*\(/i,
  ],
  'object-injection': [
    /\b[OC]:\+?\d+:\\*"[\w\\]+":\d+:/, // serialized PHP object
    /\bTzo[0-5x-z](OiJ|[MNO][DTjz]oi)/, // the same in Base64
  ],
};
