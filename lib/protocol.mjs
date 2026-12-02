import { randomUUID } from "node:crypto";
export const MAX_FRAME = 65536;
export const MAX_CONTENT = 4000;
export function envelope(
  type,
  sender,
  recipient,
  content,
  requestId = randomUUID(),
) {
  return {
    version: 1,
    type,
    sender,
    recipient,
    content,
    requestId,
    timestamp: new Date().toISOString(),
  };
}
export function encode(frame) {
  return JSON.stringify(frame) + "\n";
}
// TCP is a byte stream: one read can contain half a frame or multiple frames.
export class Decoder {
  constructor(onFrame) {
    this.buffer = Buffer.alloc(0);
    this.onFrame = onFrame;
  }
  push(chunk) {
    this.buffer = Buffer.concat([this.buffer, Buffer.from(chunk)]);
    let end;
    while ((end = this.buffer.indexOf(10)) !== -1) {
      if (end > MAX_FRAME) throw new Error("Quadro excede 64 KiB.");
      const frame = JSON.parse(this.buffer.subarray(0, end).toString("utf8"));
      this.buffer = this.buffer.subarray(end + 1);
      if (
        !frame ||
        Array.isArray(frame) ||
        frame.version !== 1 ||
        typeof frame.type !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          frame.requestId,
        )
      )
        throw new Error("Envelope inválido.");
      this.onFrame(frame);
    }
    if (this.buffer.length > MAX_FRAME)
      throw new Error("Quadro excede 64 KiB.");
  }
}
