/* Shared client-side table pager.
   Same behaviour and look as the Admin pages: 8 rows per page, a "Showing a-b of n <noun>" summary,
   and Previous / 1 2 3 / Next buttons (styled by .schedule-pagination* in layout.css).

   Static tables (server renders every row):
     <table data-pager data-pager-noun="records"> ... </table>
     optional: data-pager-size="8", and data-pager-wrap on the element the bar should follow.

   Tables that are redrawn by script:
     var pager = TablePager.mount(tbody, { noun: 'rooms', bar: barElementOrNull });
     ... after every tbody.innerHTML = ...:  pager.refresh(signatureOfFilters);
     A new signature (search text, filter value ...) goes back to page 1; the same one keeps the current page. */
(function (w, d) {
    'use strict';

    var PAGE_SIZE = 8;

    // "Loading..." / "No results" rows are one cell spanning the table: always shown, never counted.
    function isPlaceholder(tr) {
        return tr.children.length === 1 && tr.children[0].hasAttribute('colspan');
    }

    function mount(tbody, opts) {
        opts = opts || {};
        var size = opts.pageSize || PAGE_SIZE;
        var noun = opts.noun || 'items';
        var page = 1, signature = null;
        var bar = opts.bar || null, summary, controls;

        function ensureBar() {
            if (!bar) {
                var table = tbody.closest('table');
                var anchor = opts.after || (table && table.closest('[data-pager-wrap]')) || table;
                bar = d.createElement('div');
                bar.setAttribute('aria-label', noun + ' pages');
                anchor.parentNode.insertBefore(bar, anchor.nextSibling);
            }
            if (!summary || !controls) {
                bar.className = 'schedule-pagination';
                bar.innerHTML = '<span class="schedule-pagination-summary" aria-live="polite"></span>' +
                    '<div class="schedule-pagination-controls"></div>';
                summary = bar.querySelector('.schedule-pagination-summary');
                controls = bar.querySelector('.schedule-pagination-controls');
            }
        }

        function refresh(sig) {
            ensureBar();
            if (sig !== undefined && sig !== signature) { page = 1; signature = sig; }

            var all = Array.prototype.slice.call(tbody.children);
            var rows = all.filter(function (tr) { return !isPlaceholder(tr); });
            all.forEach(function (tr) { if (isPlaceholder(tr)) tr.style.display = ''; });

            var pages = Math.max(1, Math.ceil(rows.length / size));
            page = Math.min(Math.max(1, page), pages);
            var start = (page - 1) * size, end = Math.min(start + size, rows.length);
            rows.forEach(function (tr, i) { tr.style.display = (i >= start && i < end) ? '' : 'none'; });

            summary.textContent = 'Showing ' + (rows.length ? start + 1 : 0) + '-' + end + ' of ' + rows.length + ' ' + noun;

            controls.innerHTML = '';
            function add(label, target, active) {
                var b = d.createElement('button');
                b.type = 'button';
                b.className = 'schedule-page-link' + (active ? ' active' : '');
                b.textContent = label;
                if (active) b.setAttribute('aria-current', 'page');
                b.addEventListener('click', function () { page = target; refresh(); });
                controls.appendChild(b);
            }
            if (page > 1) add('Previous', page - 1, false);
            for (var n = Math.max(1, page - 2); n <= Math.min(pages, page + 2); n++) add(String(n), n, n === page);
            if (page < pages) add('Next', page + 1, false);
        }

        refresh();
        return { refresh: refresh };
    }

    function auto() {
        Array.prototype.forEach.call(d.querySelectorAll('table[data-pager]'), function (table) {
            var tbody = table.tBodies[0];
            if (!tbody) return;
            mount(tbody, {
                noun: table.getAttribute('data-pager-noun') || 'items',
                pageSize: parseInt(table.getAttribute('data-pager-size'), 10) || PAGE_SIZE
            });
        });
    }

    w.TablePager = { mount: mount, pageSize: PAGE_SIZE };
    if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', auto); else auto();
})(window, document);
