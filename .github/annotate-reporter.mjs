// node --test reporter: every failed test becomes an annotation, so failures can be read without the logs.
const esc = s => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
export default async function* annotate(source) {
  for await (const { type, data } of source) {
    if (type !== 'test:fail' || data.details?.error?.failureType === 'subtestsFailed') continue;
    const e = data.details.error, why = e.cause?.stack ?? e.cause?.message ?? e.cause ?? e.message;
    const file = (data.file ?? '').replace(/.*[\\/]test[\\/]/, 'test/');
    yield `\n::error file=${file},title=${esc(file)}::${esc(`${data.name}\n${why}`.slice(0, 1500))}\n`;
  }
}
