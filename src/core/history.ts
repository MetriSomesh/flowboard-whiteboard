import { cloneElements } from './geometry.ts';
import type { BoardElement } from './types.ts';

const MAX_HISTORY = 120;

/**
 * Immutable snapshot Undo/Redo stack with bounded memory and zero external deps.
 */
export class HistoryStack {
  private past: BoardElement[][] = [];
  private future: BoardElement[][] = [];
  private current: BoardElement[] = [];

  constructor(initial: BoardElement[] = []) {
    this.current = cloneElements(initial);
  }

  public get canUndo(): boolean {
    return this.past.length > 0;
  }

  public get canRedo(): boolean {
    return this.future.length > 0;
  }

  public get undoDepth(): number {
    return this.past.length;
  }

  public get redoDepth(): number {
    return this.future.length;
  }

  public reset(elements: BoardElement[]): void {
    this.past = [];
    this.future = [];
    this.current = cloneElements(elements);
  }

  /** Records a committed state transition (clears redo branch). */
  public push(nextState: BoardElement[]): void {
    const prevJson = JSON.stringify(this.current);
    const nextJson = JSON.stringify(nextState);
    if (prevJson === nextJson) return;

    this.past.push(this.current);
    if (this.past.length > MAX_HISTORY) {
      this.past.shift();
    }
    this.current = cloneElements(nextState);
    this.future = [];
  }

  public undo(): BoardElement[] | null {
    if (this.past.length === 0) return null;
    this.future.push(this.current);
    this.current = this.past.pop()!;
    return cloneElements(this.current);
  }

  public redo(): BoardElement[] | null {
    if (this.future.length === 0) return null;
    this.past.push(this.current);
    this.current = this.future.pop()!;
    return cloneElements(this.current);
  }
}
