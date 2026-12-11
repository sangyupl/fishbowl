export function classify(
  first: { cwd?: string; entrypoint?: string },
  ctx: { launched: boolean; linkedParentTab?: string; home?: string }
): string {
  if (!ctx.launched && ctx.linkedParentTab) return ctx.linkedParentTab
  if (!ctx.launched && first.entrypoint === 'sdk-cli') return 'Background'
  const cwd = first.cwd?.replace(/[\\/]+$/, '')
  if (!cwd) return 'home'
  if (ctx.home && cwd.toLowerCase() === ctx.home.replace(/[\\/]+$/, '').toLowerCase()) return 'home'
  return (cwd.split(/[\\/]/).pop() ?? '').toLowerCase() || 'home'
}
