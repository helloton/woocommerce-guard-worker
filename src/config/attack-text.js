/** Text that customers never write. Each group is a rule of its own, see rules.js. */
export const ATTACK_TEXT = {
  'script-injection': [
    /<\s{0,20}\/?\s{0,20}(script|iframe|object|embed|svg|math|link|meta|base|form|style)\b/i, // tags that run or load code
    /<[a-z][^>]{0,500}[\s"'/]on[a-z]{3,20}\s{0,20}=/i, // <img onerror=
    /\bon(error|load|click|focus|mouseover|toggle|pointer\w{2,8}|animation\w{3,9})\s*=\s*["'\w]/i, // onload= that breaks out of a tag
    /\b(j\s?a\s?v\s?a|v\s?b)\s?s\s?c\s?r\s?i\s?p\s?t\s*:/i, // javascript:
  ],
  'sql-injection': [
    /(\b|\d)union(\s|\(|\*\/|\/\*!\d*|\/\*.{0,100}?\*\/){1,20}((all|distinct)(\s|\(|\*\/|\/\*!\d*|\/\*.{0,100}?\*\/){1,20})?select\b/i, // union select
    /\(\s*select\s*(\*|\(|@@|0x|null\b|\d+\s*(,|from\b|where\b|--|#|limit\b)|[\w.`]+\s*\()/i, // (select ...
    /\b(sleep|benchmark|pg_sleep)\s*\(\s*[\d(]/i, // sleep(5)
    /\b(extractvalue|updatexml|load_file)\s*\(/i,
    /\binformation_schema\b|\binto\s+(out|dump)file\b|\bwaitfor\s+delay\b|\bdrop\s+table\b/i,
    /['"`]\s{0,20}\){0,5}\s{0,20}(or|and)\s{1,20}\({0,5}\s{0,20}(?<quote>['"`]?)(?<word>\w+)\k<quote>\s*(=|like\b)\s*\k<quote>?\k<word>\b/i, // ' or 1=1
  ],
  'path-traversal': [
    /(^|[/\\=\s"'])\.\.[/\\]/, // ../
    /\/etc\/(passwd|shadow)|\bwp-config\b/i,
    /\b(php|phar|zip|data|expect|glob|file|gopher|dict):\/\//i,
  ],
  'php-code': [
    /<\?(php|=)/i,
    /\b(shell_exec|passthru|proc_open|call_user_func(_array)?|create_function|file_put_contents|base64_decode|gzinflate|str_rot13|phpinfo)\s*\(/i,
    /\b(eval|assert|system|exec|popen)\s*\(\s*(['"$]|\w+\s*\()/i,
  ],
  'object-injection': [
    /(^|[;{"'\s&=|:])[OC]:\+?\d+:"[\w\\]+":\d+:/, // serialized PHP object
  ],
};
