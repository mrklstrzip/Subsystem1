(function () {
    'use strict';

    var controls = Array.prototype.slice.call(document.querySelectorAll('[data-filter-control]'));
    if (!controls.length) return;

    function closeAll(except) {
        controls.forEach(function (control) {
            if (control === except) return;
            control.classList.remove('open');
            var toggle = control.querySelector('.completed-filter-toggle');
            if (toggle) toggle.setAttribute('aria-expanded', 'false');
        });
    }

    controls.forEach(function (control) {
        var toggle = control.querySelector('.completed-filter-toggle');
        var select = control.querySelector('select');
        var valueText = control.querySelector('.completed-filter-value');
        if (!toggle || !select || !valueText) return;

        toggle.addEventListener('click', function () {
            var shouldOpen = !control.classList.contains('open');
            closeAll(control);
            control.classList.toggle('open', shouldOpen);
            toggle.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
        });

        control.querySelectorAll('.completed-filter-option').forEach(function (option) {
            option.addEventListener('click', function () {
                select.value = option.getAttribute('data-value') || '';
                valueText.textContent = option.textContent.trim();
                control.classList.toggle('is-active', select.value !== '');
                control.querySelectorAll('.completed-filter-option').forEach(function (item) {
                    var selected = item === option;
                    item.classList.toggle('selected', selected);
                    item.setAttribute('aria-selected', selected ? 'true' : 'false');
                });
                closeAll();
                select.form.submit();
            });
        });
    });

    document.addEventListener('click', function (event) {
        if (!event.target.closest('[data-filter-control]')) closeAll();
    });

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') closeAll();
    });
})();