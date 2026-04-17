const SOUNDS = {
  tap: 'https://assets.mixkit.co/active_storage/sfx/2571/2571-preview.mp3',
  win: 'https://assets.mixkit.co/active_storage/sfx/1435/1435-preview.mp3',
  click: 'https://assets.mixkit.co/active_storage/sfx/2568/2568-preview.mp3',
  error: 'https://assets.mixkit.co/active_storage/sfx/2572/2572-preview.mp3',
  start: 'https://assets.mixkit.co/active_storage/sfx/2571/2571-preview.mp3',
  move: 'https://assets.mixkit.co/active_storage/sfx/2569/2569-preview.mp3',
};

class SoundService {
  private audioCache: Map<string, HTMLAudioElement> = new Map();
  private userInteracted: boolean = false;

  constructor() {
    if (typeof window !== 'undefined') {
      // Preload sounds immediately
      Object.entries(SOUNDS).forEach(([key, url]) => {
        const audio = new Audio(url);
        audio.preload = 'auto';
        this.audioCache.set(key, audio);
      });

      // Listen for first user interaction to unlock audio
      const unlock = () => {
        if (this.userInteracted) return;
        this.userInteracted = true;
        
        // Try to play a silent sound to unlock audio context in some browsers
        this.audioCache.forEach(audio => {
          audio.play().then(() => {
            audio.pause();
            audio.currentTime = 0;
          }).catch(() => {});
        });

        window.removeEventListener('click', unlock);
        window.removeEventListener('keydown', unlock);
        window.removeEventListener('touchstart', unlock);
      };
      window.addEventListener('click', unlock);
      window.addEventListener('keydown', unlock);
      window.addEventListener('touchstart', unlock);
    }
  }

  play(soundName: keyof typeof SOUNDS) {
    const audio = this.audioCache.get(soundName);
    if (audio) {
      const clone = audio.cloneNode(true) as HTMLAudioElement;
      clone.volume = 0.4;
      clone.play().catch(() => {
        // Fallback if clone fails
        audio.currentTime = 0;
        audio.play().catch(() => {});
      });
    }
  }
}

export const soundService = new SoundService();
