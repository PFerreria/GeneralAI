export const cx = (...a: (string | false | undefined)[]) => a.filter(Boolean).join(' ')
