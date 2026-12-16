import { createInterface, type Interface } from 'node:readline';

/** Preguntas en la terminal con UNA sola interfaz. `hidden` no muestra lo que escribes. */
export class Prompter {
  private readonly rl: Interface;
  private muted = false;
  private readonly lines: string[] = [];
  private waiting: ((line: string) => void) | undefined;

  constructor() {
    this.rl = createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: process.stdin.isTTY,
    });
    const rlAny = this.rl as unknown as {
      _writeToOutput?: (s: string) => void;
    };
    const original = rlAny._writeToOutput?.bind(this.rl);
    rlAny._writeToOutput = (s: string) => {
      if (!this.muted) original?.(s);
    };
    this.rl.on('line', (line) => {
      if (this.waiting) {
        const w = this.waiting;
        this.waiting = undefined;
        w(line);
      } else this.lines.push(line);
    });
  }

  ask(question: string, hidden = false): Promise<string> {
    process.stdout.write(question);
    this.muted = hidden;
    return new Promise((resolve) => {
      const done = (line: string) => {
        this.muted = false;
        if (hidden) process.stdout.write('\n');
        resolve(line);
      };
      const buffered = this.lines.shift();
      if (buffered !== undefined) done(buffered);
      else this.waiting = done;
    });
  }

  close(): void {
    this.rl.close();
  }
}
