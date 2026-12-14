export function databaseFailure(error: unknown): { code?: string; constraint?: string } {
  let cause = error;
  for (let i = 0; i < 5 && cause && typeof cause === 'object'; i++) {
    if ('code' in cause && typeof cause.code === 'string') {
      const constraint =
        'constraint' in cause && typeof cause.constraint === 'string'
          ? cause.constraint
          : undefined;
      return { code: cause.code, constraint };
    }
    cause = 'cause' in cause ? cause.cause : undefined;
  }
  return {};
}

export function isUnavailable(code?: string) {
  return /^(08|ECONN|ENOTFOUND|ETIMEDOUT|57P0|55P03|53300|57014)/.test(code ?? '');
}
