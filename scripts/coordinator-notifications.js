/* Capstone Coordinator - notification drawer.
   The drawer is drawn by the server and Notifs.js handles opening, tabs and counts.
   This file only saves "read" when a notification is clicked. */
(function () {
    'use strict';

    var panel = document.getElementById('notifPanel');
    if (!panel) return;

    var body = document.getElementById('notifBody');
    var source = body && body.getAttribute('data-source');
    if (body && source) {
        fetch(source, {
            credentials: 'same-origin',
            headers: { 'X-Requested-With': 'XMLHttpRequest' }
        }).then(function (response) {
            if (!response.ok) throw new Error('Notification request failed.');
            return response.text();
        }).then(function (markup) {
            body.innerHTML = markup;
            document.dispatchEvent(new Event('coordinator:notifications-loaded'));
        }).catch(function () {
            body.innerHTML = '<p role="alert" style="padding:24px 20px; color:#6b7280; font-size:13px; text-align:center;">Notifications could not be loaded.</p>';
        });
    }

    // capture phase: runs before Notifs.js changes the item
    panel.addEventListener('click', function (e) {
        var target = e.target;
        if (!(target instanceof Element)) return;

        var item = target.closest('.notif-item');
        if (!item || !item.classList.contains('unread')) return;

        var nid = item.getAttribute('data-id');
        if (!nid) return;

        try {
            fetch('/CapstoneCoordinator/CoordinatorApi/notificationRead', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
                body: JSON.stringify({ id: nid }),
                keepalive: true
            });
        } catch (err) { /* it will simply show as unread again next time */ }
    }, true);
})();
