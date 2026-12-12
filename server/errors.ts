export interface FieldIssue {
  path: (string | number)[];
  message: string;
}

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues?: FieldIssue[];

  constructor(status: number, code: string, message: string, issues?: FieldIssue[]) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}
