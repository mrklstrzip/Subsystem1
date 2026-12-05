/* Title Screening > Recent screenings: show 5 at a time ("1-5 of 30") with Prev / Next. */
(function () {
    'use strict';

    var PAGE_SIZE = 5;
    var items = Array.prototype.slice.call(document.querySelectorAll('#recentScreenings .recent-item'));
    var pager = document.getElementById('recentPager');
    var label = document.getElementById('recentPagerText');
    var controls = document.getElementById('recentPagerControls');
    if (!items.length || !pager || !label || !controls) return;

    var page = 0;
    var pages = Math.ceil(items.length / PAGE_SIZE);

    function draw() {
        var from = page * PAGE_SIZE;
        var to = Math.min(from + PAGE_SIZE, items.length);

        items.forEach(function (el, i) { el.hidden = i < from || i >= to; });
        pager.hidden = pages <= 1;
        label.textContent = 'Showing ' + (from + 1) + '-' + to + ' of ' + items.length + ' screenings';
        controls.innerHTML = '';
        function add(labelText, target, active) {
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'schedule-page-link' + (active ? ' active' : '');
            button.textContent = labelText;
            if (active) button.setAttribute('aria-current', 'page');
            button.addEventListener('click', function () { page = target; draw(); });
            controls.appendChild(button);
        }
        if (page > 0) add('Previous', page - 1, false);
        for (var n = Math.max(0, page - 2); n <= Math.min(pages - 1, page + 2); n++) add(String(n + 1), n, n === page);
        if (page < pages - 1) add('Next', page + 1, false);
    }

    draw();
})();
