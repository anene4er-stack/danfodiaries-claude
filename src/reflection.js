// Shared settings for Claude reflections on every law tab.

// Room for a full reflection. Prompts also ask for about 450 words, so this
// is a ceiling, not a target, and keeps the request well inside the
// Netlify function time limit.
export const REFLECTION_MAX_TOKENS = 2000;

// Appended to every reflection prompt so all sections fit.
export const LENGTH_GUIDE =
  'Keep the whole reflection under about 450 words: two to four sentences, or a short list, per section. Include every section.';

export const CUT_SHORT_NOTE =
  '_This reflection reached its length limit and was cut short. Try a shorter entry, or ask about one part of it._';

// Joins the text parts of a Claude response. If Claude ran out of room,
// drops the unfinished last paragraph and says so, instead of stopping mid-word.
export function reflectionText(response) {
  let text = (response.content || [])
    .map((part) => (part.type === 'text' ? part.text : ''))
    .join('\n')
    .trim();
  if (response.stop_reason === 'max_tokens' && text) {
    const lastBreak = text.lastIndexOf('\n\n');
    if (lastBreak > 0) text = text.slice(0, lastBreak).trim();
    text = `${text}\n\n${CUT_SHORT_NOTE}`;
  }
  return text;
}
