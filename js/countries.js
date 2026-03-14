export class CountryStore {
  constructor() {
    this.countries = [];
    this.imageCache = new Map();
  }

  async load() {
    const res = await fetch('data/countries.json');
    this.countries = await res.json();
    return this.countries;
  }

  loadFlagImage(iso2) {
    if (this.imageCache.has(iso2)) return this.imageCache.get(iso2);
    const promise = new Promise(resolve => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = `https://flagcdn.com/w320/${iso2.toLowerCase()}.png`;
    });
    this.imageCache.set(iso2, promise);
    return promise;
  }
}
