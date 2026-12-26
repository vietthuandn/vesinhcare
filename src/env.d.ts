type NetlifyLocals = import("@astrojs/netlify").NetlifyLocals;

declare namespace App {
  interface Locals extends Partial<NetlifyLocals> {
    user?: { id: number; username: string; master: boolean };
  }
}
