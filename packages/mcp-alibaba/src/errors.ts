export class AlibabaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AlibabaError";
  }
}
