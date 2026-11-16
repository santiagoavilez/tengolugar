/**
 * A send the provider never answered (timeout, abort): the request was on its
 * way, so the client may have received the message. Callers keep their claim
 * instead of retrying or falling back to another channel.
 */
export class UnconfirmedSendError extends Error {
  constructor(channel: "WhatsApp reminder" | "Push", reason: string) {
    super(`${channel} delivery unconfirmed: ${reason}`);
    this.name = "UnconfirmedSendError";
  }
}
