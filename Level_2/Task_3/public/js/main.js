document.documentElement.classList.add('js-ready');

const nav = document.getElementById('siteNav');
const revealItems = document.querySelectorAll('.reveal');
const counters = document.querySelectorAll('[data-count]');

function updateNavbar() {
    nav.classList.toggle('scrolled', window.scrollY > 40);
}

function countUp(element) {
    const target = Number(element.dataset.count);
    const duration = 1200;
    const start = performance.now();

    function step(now) {
        const progress = Math.min((now - start) / duration, 1);
        element.textContent = Math.round(target * progress);

        if (progress < 1) {
            requestAnimationFrame(step);
        }
    }

    requestAnimationFrame(step);
}

const observer = new IntersectionObserver((entries, watcher) => {
    entries.forEach(entry => {
        if (!entry.isIntersecting) {
            return;
        }

        if (entry.target.dataset.count !== undefined) {
            countUp(entry.target);
        } else {
            entry.target.classList.add('visible');
        }

        watcher.unobserve(entry.target);
    });
}, { threshold: 0.15 });

revealItems.forEach(item => observer.observe(item));
counters.forEach(counter => observer.observe(counter));

window.addEventListener('scroll', updateNavbar, { passive: true });
updateNavbar();
