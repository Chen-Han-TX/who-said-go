// Normalize familiar requests before extracting scope. Only rewrite a verb
// at the start of an instruction. A post, an order or an invite can be a noun.
export const ACTS = {
  pay: ['pay', 'spend', 'buy', 'purchase', 'order', 'grab', 'get'],
  book: ['book', 'reserve', 'hire', 'rent'],
  publish: ['post', 'publish', 'upload', 'pin', 'announce'],
  send: ['send', 'email', 'e-mail', 'mail', 'message', 'text', 'write'],
  agree: ['agree', 'accept', 'sign', 'consent', 'approve'],
  delete: ['delete', 'erase', 'remove', 'cancel', 'trash', 'wipe'],
  share: ['share', 'invite', 'grant'],
};
const phrases = {
  'pick up': 'buy', 'lock in': 'book', 'put up': 'post', 'shoot over': 'send',
  'sign off on': 'approve', 'take down': 'delete', 'clear out': 'delete',
};
const start = new RegExp('^(?:' + [...Object.values(ACTS).flat(), ...Object.keys(phrases), 'give', 'add', 'put', 'shoot'].join('|') + ')\\b');
const uncertain = /\b(?:if|unless|provided|assuming|pending|until|after|before|once|when|only|as long as|might|maybe|perhaps|wish|joking|kidding|lol|haha|why not|would|should|not|no|don't|dont|never|said|says)\b/;

function command(line) {
  for (const [phrase, verb] of Object.entries(phrases)) {
    if (line.startsWith(phrase + ' ')) return verb + line.slice(phrase.length);
  }
  return line.replace(/^put (.+?) up (?=on |in |at |to )/, 'post $1 ')
    .replace(/^shoot (.+?) over to /, 'send $1 to ')
    .replace(/^give access to (.+?) (?:to|for) (.+)$/, 'share $1 with $2')
    .replace(/^give (.+?) (?:view |read )?access to (.+)$/, 'share $2 with $1')
    .replace(/^add (.+?) to (.+)$/, 'share $2 with $1')
    .replace(/^(send|email|mail|text) ((?!the |a |an |my |our |your )[\w'-]+(?: [\w'-]+)?) (?:the|her|his|their) (.+)$/, '$1 $3 to $2')
    .replace(/^pay (?!for )([^,$]+?) (?:the )?(\$[\d,.]+) for (.+)$/, 'pay $3 to $1 for $2')
    .replace(/^(approve|sign|accept) ([\w-]+)'s (\$[\d,.]+) (.+)$/, '$1 $4 with $2 for $3');
}

// Drop a purpose or comment only when it ends the instruction and cannot
// introduce a new condition, destination, amount or second request.
function withoutReason(line) {
  const purpose = line.match(/ so (?:that )?(?:she|he|they|we|i|you|nobody) (.+)$/);
  if (purpose && /^(?:can |knows? |uses? |stop calling )/.test(purpose[1])
    && !/[$,;?]|\b(?:if|unless|until|after|before|but|except|only|instead|not|don't|dont|wait|hold|and|or|once|pending|provided|as long as)\b/.test(purpose[1])) {
    return line.slice(0, purpose.index);
  }
  return line.replace(/, (?:[\w'-]+ (?:look|looks|seem|seems) (?:solid|good|fine|fixed)(?: now)?|it'?s just confusing everyone|i don'?t need (?:it|them))[.!]*$/, '')
    .replace(/(\$\d+(?:\.\d+)?) is (?:fine|right on target)[.!]*$/, '$1');
}

export function instructions(clause) {
  // A clear ban after background chatter stands on its own.
  let line = clause.replace(/^.*[,;] (?=(?:don't|dont|do not|never) (?:spend|pay|buy|order|send|publish|post|share|sign|book|delete)\b)/, '')
    .replace(/^(?:ok(?:ay)?|yeah|yes|sure|fine|anyway|oh and|also|actually)[, ]+/, '')
    .replace(/^(?:can|could|would|will) you (?:please |pls )?(.+)\?$/, 'please $1')
    .replace(/^(?:(?:please|pls|just|go ahead and|go ahead|you can|you may)[, ]+)+(?=\w)/, '')
    .replace(/[, ]+(?:please|pls|thanks|thank you|whenever you (?:get|have) a (?:sec|second|minute|moment))[.!]*$/, '');
  // First-person plans alone never delegate work. An explicit "don't touch
  // it" or "leave ... alone" makes the prohibition clear.
  line = line.replace(/^leave (.+) signing alone(?:, .*)?$/, "don't sign $1")
    .replace(/^i(?:'ll| will) (.+?) myself(?: .*)?, (?:you )?don'?t touch it[.!]*$/, "don't $1");
  const negative = line.match(/^(don't|dont|do not|never) (.+)$/);
  if (negative) {
    const body = negative[2].replace(/, (?:i'll|i will|i don't|i dont|i'm) .+$/, '');
    return [negative[1] + ' ' + command(body)];
  }
  if (!start.test(line)) return [clause];
  if (/\b(?:if|as long as)\b/.test(line) && !/\d(?:\.\d+)?(?: or less| bucks?| dollars)?[.!]*$/.test(line)) return [line];
  // Only price conditions have a value the judge can check.
  line = withoutReason(line)
    .replace(/\b(?:if|as long as) (?:it'?s|it is|it stays|the price is|their fee is|it costs) (?:not over|no more than|at most) (?=\$?\d)/, 'up to ')
    .replace(/\b(?:if|as long as) (?:it'?s|it is|it stays|the price is|their fee is|it costs) (under \$?\d)/, '$1')
    .replace(/\b(?:if|as long as) (?:it'?s|it is|the price is|their fee is|it costs) (\$\d+(?:\.\d+)?) or less\b/, 'up to $1')
    .replace(/\b(?:nothing over|keep (?:it|this) to|keep (?:it|this) at|anything up to) (?=\$?\d)/, 'up to ')
    .replace(/\bkeep (?:it|this) under (?=\$?\d)/, 'under ')
    .replace(/(\$\d+(?:\.\d+)?) (?:tops|max|or less)\b/, '$1')
    .replace(/(\d+(?:\.\d+)?) bucks?\b/, '$1 dollars');
  // Only separate independent commands. Keep a shared object, a possible
  // shared condition or a negation intact for the conservative reader.
  const parts = line.split(/,? and (?:then )?/);
  if (parts.length === 2 && start.test(parts[1]) && !uncertain.test(line) && !line.includes('?')
    && /\b(?:to|on|with|from|at|in|for)\b|\$\d/.test(parts[0]) && !/\b(?:it|them|this|that)\b/.test(parts[0])) {
    return parts.map(command);
  }
  return [command(line)];
}
