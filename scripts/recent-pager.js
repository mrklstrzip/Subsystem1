/* Title Screening > Recent screenings: 5 at a time, with the same pagination bar as Manuscript Management
   ("Showing 1-5 of 30 screenings" + Previous / 1 2 3 / Next). */
(function () {
    'use strict';

    var PAGE_SIZE = 5;
    var items = Array.prototype.slice.call(document.querySelectorAll('#recentScreenings .recent-item'));
    var bar = document.getElementById('schedulePagination');
    var summary = document.getElementById('schedulePaginationSummary');
    var controls = document.getElementById('schedulePaginationControls');
    if (!items.length || !bar || !summary || !controls) return;

    var page = 1;
    var totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));

    function button(label, target, active, disabled) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'schedule-page-link' + (active ? ' active' : '');
        b.textContent = label;
        b.disabled = !!disabled;
        if (active) b.setAttribute('aria-current', 'page');
        b.setAttribute('data-page', target);
        controls.appendChild(b);
    }

    function draw() {
        var first = (page - 1) * PAGE_SIZE;
        var last = Math.min(first + PAGE_SIZE, items.length);
        items.forEach(function (el, i) { el.hidden = i < first || i >= last; });
        summary.textContent = 'Showing ' + (first + 1) + '-' + last + ' of ' + items.length + ' screenings';

        controls.innerHTML = '';
        button('Previous', Math.max(1, page - 1), false, page <= 1);
        for (var p = Math.max(1, page - 2); p <= Math.min(totalPages, page + 2); p++) button(String(p), p, p === page, false);
        button('Next', Math.min(totalPages, page + 1), false, page >= totalPages);
    }

    controls.addEventListener('click', function (event) {
        var b = event.target.closest ? event.target.closest('[data-page]') : null;
        if (!b || b.disabled) return;
        page = parseInt(b.getAttribute('data-page'), 10) || 1;
        draw();
        var list = document.getElementById('recentScreenings');
        if (list && list.scrollIntoView) list.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });

    draw();
})();
