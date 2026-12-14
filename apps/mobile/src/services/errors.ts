export class ApiError extends Error {
  code: string;
  status: number;
  readonly requestId: string | null;
  constructor(code: string, message: string, status = 0, requestId: string | null = null) {
    super(message);
    this.name = 'ApiError'; this.code = code; this.status = status;
    this.requestId = requestId;
  }
}

export function connectionError(timedOut: boolean, recoveryHint?: string): ApiError {
  const message = timedOut
    ? '잇다 서버의 응답이 늦어지고 있어요. 잠시 후 다시 시도해 주세요.'
    : '잇다 서버에 연결할 수 없어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
  return new ApiError('NETWORK_ERROR', recoveryHint ? `${message} ${recoveryHint}` : message);
}
