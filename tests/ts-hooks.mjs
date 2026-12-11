// Lets `node --test` import the app's TypeScript modules directly: Node strips the types,
// this hook only maps extensionless relative imports (`./amount`) to `./amount.ts`.
export async function resolve(specifier, context, next) {
  if (/^\.{1,2}\//.test(specifier) && !/\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL?.endsWith('.ts')) {
    try { return await next(`${specifier}.ts`, context) }
    catch { /* fall through */ }
  }
  return next(specifier, context)
}
