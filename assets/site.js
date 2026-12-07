// Bitcoin Uitgelegd — gedeeld gedrag voor alle pagina's.
// Bewust klein: het menu op smalle schermen en de knop "terug naar boven".
// Animaties en leesvoortgang regelt de stylesheet (scroll-driven CSS).

const menuKnop = document.querySelector('.mobile-menu-toggle');
const menu = document.getElementById('navLinks');

if (menuKnop && menu) {
    const zetMenu = (open) => {
        menu.classList.toggle('active', open);
        menuKnop.setAttribute('aria-expanded', String(open));
    };

    menuKnop.addEventListener('click', () => zetMenu(!menu.classList.contains('active')));

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && menu.classList.contains('active')) {
            zetMenu(false);
            menuKnop.focus();
        }
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.main-nav')) zetMenu(false);
    });
}

const naarBoven = document.getElementById('backToTop');

if (naarBoven) {
    const rustig = window.matchMedia('(prefers-reduced-motion: reduce)');

    naarBoven.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: rustig.matches ? 'auto' : 'smooth' });
    });

    const werkBij = () => naarBoven.classList.toggle('visible', window.scrollY > 600);
    window.addEventListener('scroll', werkBij, { passive: true });
    werkBij();
}
