// Plays the drawings in /exercise-art. Each file holds one SVG path per line,
// and each line is one frame of the movement.
(function () {
    const loaded = {};

    function load(base, art) {
        loaded[art] ??= fetch(`${base}/${encodeURIComponent(art)}.txt`)
            .then((r) => (r.ok ? r.text() : ''))
            .then((text) => text.split('\n').filter((line) => line.trim() !== ''))
            .catch(() => {
                delete loaded[art];
                return [];
            });
        return loaded[art];
    }

    // One drawing. A moving one goes to its last frame and back.
    window.exerciseDrawing = (base, art) => ({
        frames: [],
        step: 0,
        timer: null,
        watcher: null,
        visible: false,

        get path() {
            const last = this.frames.length - 1;
            return this.frames[last > 0 ? last - Math.abs((this.step % (last * 2)) - last) : 0] ?? '';
        },

        // Fetched and played only while on screen: a page can hold dozens.
        init() {
            this.watcher = new IntersectionObserver(async ([entry]) => {
                clearInterval(this.timer);
                this.visible = entry.isIntersecting;
                if (!this.visible) return;
                this.frames = await load(base, art);
                clearInterval(this.timer);
                if (this.visible && this.frames.length > 1) {
                    this.timer = setInterval(() => this.step++, 390);
                }
            });
            this.watcher.observe(this.$el);
        },

        destroy() {
            this.watcher?.disconnect();
            this.visible = false;
            clearInterval(this.timer);
        },
    });

    // The form for one exercise. `arts` maps each drawing to the muscles,
    // equipment and level of the exercise it belongs to.
    window.exerciseForm = (wire, arts) => ({
        search: '',
        all: false,
        limit: 18,
        // Set once someone types a name, which is then never replaced.
        named: wire.name !== '',

        get matches() {
            const words = this.search.toLowerCase().split(/[\s-]+/).filter(Boolean);
            const found = Object.keys(arts).filter((art) => {
                if (words.length) return words.every((word) => art.includes(word));
                return this.all || !wire.muscle || arts[art].muscles.includes(wire.muscle);
            });
            // The chosen one stays in sight.
            return wire.art ? [wire.art, ...found.filter((art) => art !== wire.art)] : found;
        },

        pickMuscle(muscle) {
            wire.muscle = muscle;
            wire.secondary_muscles = wire.secondary_muscles.filter((m) => m !== muscle);
            this.limit = 18;
        },

        pickArt(art) {
            if (wire.art === art) {
                wire.art = '';
                return;
            }
            wire.art = art;
            if (!this.named) wire.name = this.label(art);
            if (!wire.equipment) wire.equipment = arts[art].equipment;
            if (!wire.muscle) wire.muscle = arts[art].muscles[0];
        },

        also(muscle) {
            return wire.secondary_muscles.includes(muscle);
        },

        toggleAlso(muscle) {
            wire.secondary_muscles = this.also(muscle)
                ? wire.secondary_muscles.filter((m) => m !== muscle)
                : [...wire.secondary_muscles, muscle];
        },

        label(art) {
            return art.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
        },
    });
})();
