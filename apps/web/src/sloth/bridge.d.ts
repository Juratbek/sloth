/** What Sloth's watcher answers to its settings; set by the desktop app's preload, absent in a browser. */
interface SlothBridge {
  call(name: string, ...args: unknown[]): Promise<any>;
  /** Tells when Sloth did something or a setting changed elsewhere. Returns how to stop listening. */
  onChange(listener: () => void): () => void;
}

interface Window {
  sloth?: SlothBridge;
}
