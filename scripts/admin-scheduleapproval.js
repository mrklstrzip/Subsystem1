/* Admin - Schedule Approval (view only). Search / filters and the details pop-up of the Dean's page, without Approve or Reject. */
(function () {
    'use strict';

    function $(id) { return document.getElementById(id); }

    var config = $('saConfig');
    if (!config) return; // page has no schedule pop-up

    var detailsUrl = config.dataset.detailsUrl;
    var manuscriptUrl = config.dataset.manuscriptUrl;

    var overlay = $('saOverlay');
    var currentId = null;
    var pdfDocument = null;
    var pdfPageNumber = 1;
    var pdfZoom = 1;
    var pdfLoadId = 0;
    var pdfRenderTask = null;
    if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
            'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }

    function expired() {
        try { localStorage.removeItem('loggedInUser'); } catch (e) { }
        window.location.href = '/Auth/Login/login';
    }

    function esc(s) {
        var d = document.createElement('div');
        d.textContent = s == null ? '' : s;
        return d.innerHTML;
    }

    /* ---------- Filters (Schedule Approval page only) ---------- */
    if ($('saSearch')) {
        var saPage = 1, saPageSize = 8;
        var applyFilters = function () {
            var q = $('saSearch').value.trim().toLowerCase();
            var p = $('fProgram').value, s = $('fStatus').value, a = $('fAdviser').value;
            var sy = $('fSY') ? $('fSY').value : 'all';
            var rows = Array.prototype.slice.call(document.querySelectorAll('#saTable tbody tr[data-id]'));
            var matching = rows.filter(function (tr) {
                var ok = (!q || tr.dataset.search.indexOf(q) > -1) &&
                    (!p || tr.dataset.program === p) &&
                    (!s || tr.dataset.status === s) &&
                    (!a || tr.dataset.adviser === a) &&
                    (!sy || sy === 'all' || !tr.dataset.sy || tr.dataset.sy === sy);
                return ok;
            });
            var pages = Math.max(1, Math.ceil(matching.length / saPageSize));
            saPage = Math.min(saPage, pages);
            rows.forEach(function (tr) { tr.style.display = 'none'; });
            matching.slice((saPage - 1) * saPageSize, saPage * saPageSize).forEach(function (tr) { tr.style.display = ''; });
            $('saEmpty').style.display = matching.length ? 'none' : 'block';
            Array.prototype.forEach.call(document.querySelectorAll('#saTable .sy-empty-row'), function (row) { row.style.display = 'none'; });
            $('saPaginationSummary').textContent = 'Showing ' + (matching.length ? (saPage - 1) * saPageSize + 1 : 0) + '-' + Math.min(saPage * saPageSize, matching.length) + ' of ' + matching.length + ' schedules';
            var controls = $('saPaginationControls'); controls.innerHTML = '';
            function button(label, target, active, disabled) {
                var b = document.createElement('button'); b.type = 'button'; b.className = 'schedule-page-link' + (active ? ' active' : ''); b.textContent = label; b.disabled = disabled;
                if (active) b.setAttribute('aria-current', 'page');
                b.addEventListener('click', function () { saPage = target; applyFilters(); }); controls.appendChild(b);
            }
            if (saPage > 1) button('Previous', saPage - 1, false, false);
            for (var n = Math.max(1, saPage - 2); n <= Math.min(pages, saPage + 2); n++) button(String(n), n, n === saPage, false);
            if (saPage < pages) button('Next', saPage + 1, false, false);
        };
        ['saSearch', 'fSY', 'fProgram', 'fStatus', 'fAdviser'].forEach(function (id) {
            if (!$(id)) return;
            $(id).addEventListener(id === 'saSearch' ? 'input' : 'change', function () { saPage = 1; applyFilters(); });
        });
        applyFilters();
    }

    /* ---------- Modal ---------- */
    function setStatusBadge(el, status) {
        el.textContent = status;
        el.className = 'sa-status ' + (status === 'Approved' ? 'st-approved' : status === 'Rejected' ? 'st-rejected' : 'st-toapprove');
    }

    function clearManuscript() {
        pdfLoadId++;
        if (pdfRenderTask) { pdfRenderTask.cancel(); pdfRenderTask = null; }
        if (pdfDocument) { pdfDocument.destroy(); pdfDocument = null; }
        $('saPdfCanvas').hidden = true;
        $('saPdfPage').textContent = $('saPdfPages').textContent = '\u2014';
        $('mManuscriptOpen').hidden = true;
        $('saPdfMessage').hidden = false;
        $('saPdfMessage').textContent = 'No PDF manuscript is available for this submission.';
        $('saPdfPrev').disabled = true;
        $('saPdfNext').disabled = true;
    }

    function renderManuscriptPage() {
        if (!pdfDocument) return;
        pdfDocument.getPage(pdfPageNumber).then(function (page) {
            var canvas = $('saPdfCanvas');
            var context = canvas.getContext('2d');
            var base = page.getViewport({ scale: 1 });
            var maxWidth = Math.max(100, $('saPdfCanvasWrap').clientWidth - 24);
            var viewport = page.getViewport({ scale: Math.min(maxWidth / base.width, 1.5) * pdfZoom });
            var ratio = window.devicePixelRatio || 1;
            canvas.width = Math.floor(viewport.width * ratio);
            canvas.height = Math.floor(viewport.height * ratio);
            canvas.style.width = Math.floor(viewport.width) + 'px';
            canvas.style.height = Math.floor(viewport.height) + 'px';
            context.setTransform(ratio, 0, 0, ratio, 0, 0);
            if (pdfRenderTask) pdfRenderTask.cancel();
            pdfRenderTask = page.render({ canvasContext: context, viewport: viewport });
            pdfRenderTask.promise.catch(function () { });
            $('saPdfPage').textContent = pdfPageNumber;
            $('saPdfPages').textContent = pdfDocument.numPages;
            $('saPdfPrev').disabled = pdfPageNumber <= 1;
            $('saPdfNext').disabled = pdfPageNumber >= pdfDocument.numPages;
        }).catch(function () { });
    }

    function loadManuscript(id, available) {
        clearManuscript();
        var loadId = pdfLoadId;
        if (!available || !manuscriptUrl) return;
        var href = manuscriptUrl + (manuscriptUrl.indexOf('?') >= 0 ? '&' : '?') + 'id=' + encodeURIComponent(id);
        var link = $('mManuscriptOpen');
        var message = $('saPdfMessage');
        link.href = href;
        link.hidden = false;
        message.textContent = 'Loading manuscript…';
        if (!window.pdfjsLib) { message.textContent = 'The PDF viewer could not be loaded. Use Open PDF to view the manuscript.'; return; }
        fetch(href, { credentials: 'same-origin', cache: 'no-store', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
            .then(function (response) {
                if (!response.ok) { var error = new Error('Unable to load the PDF.'); error.status = response.status; throw error; }
                return response.arrayBuffer();
            })
            .then(function (buffer) {
                if (loadId !== pdfLoadId) return null;
                var bytes = new Uint8Array(buffer);
                if (new TextDecoder('ascii').decode(bytes.subarray(0, 1024)).indexOf('%PDF-') < 0)
                    throw new Error('The response is not a PDF.');
                return window.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false, enableXfa: false }).promise;
            })
            .then(function (doc) {
                if (!doc) return;
                if (loadId !== pdfLoadId) { doc.destroy(); return; }
                pdfDocument = doc;
                pdfPageNumber = 1;
                pdfZoom = 1;
                $('saPdfCanvas').hidden = false;
                message.hidden = true;
                renderManuscriptPage();
            })
            .catch(function (error) {
                if (loadId !== pdfLoadId) return;
                message.textContent = error && error.status === 404
                    ? 'No PDF manuscript is attached to this schedule.'
                    : 'Could not load the Cloudinary manuscript. Use Open PDF to try again.';
            });
    }

    function openModal(id) {
        currentId = id;
        clearManuscript();
        fetch(detailsUrl + '?id=' + encodeURIComponent(id), { credentials: 'same-origin', cache: 'no-store', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
            .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
            .then(function (d) {
                if (d && d.unauthorized) { expired(); return; }
                if (d && d.success === false) { alert(d.message || 'Unable to load schedule details.'); return; }
                $('mTitle').textContent = d.ProjectTitle;
                $('mSubmitted').textContent = d.DateSubmitted;
                $('mSubmittedSmall').textContent = 'Submitted ' + d.DateSubmitted;
                (function () {
                    var src = d.KeywordSource === 'pdf' ? 'PDF' : d.KeywordSource === 'gemini-pdf' ? 'Gemini PDF keyword list' : d.KeywordSource === 'gemini-generated' ? 'Gemini analysis of the full PDF' : d.KeywordSource === 'submission-metadata' ? 'submission metadata' : '';
                    var note = $('mKeywordNote');
                    if (!note) return;
                    note.textContent = d.Keywords
                        ? d.Keywords + (src ? ' \u00b7 Source: ' + src : '') + (d.KeywordSource === 'pdf-unavailable' ? ' \u00b7 PDF extraction was unavailable; using submission metadata.' : '')
                        : (d.KeywordSource === 'pdf-unavailable' ? 'Could not extract keywords from the PDF. Panel matching used the title and abstract.' : 'No manuscript keywords were found. Panel matching used the title and abstract.');
                })();
                setStatusBadge($('mStatus'), d.Status);
                $('mStudent').textContent = d.Student;
                $('mProgram').textContent = d.ProgramSection;
                $('mAdviser').textContent = d.Adviser;
                $('mTime').textContent = d.Time;
                $('mDate').textContent = d.DefenseDate;
                $('mRoom').textContent = d.Room;
                var note = $('mRejectNote');
                if (note) {
                    note.hidden = !(d.Status === 'Rejected' && d.RejectReason);
                    $('mRejectReason').textContent = d.RejectReason || '';
                }

                $('mPanelists').innerHTML = d.Panelists.map(function (p) {
                    var pct = (p.Percent === null || p.Percent === undefined) ? '\u2014' : Number(p.Percent).toFixed(1) + '%';
                    var role = p.Role || 'Member';
                    return '<div class="sa-panel-row"><span>' + esc(p.Name) +
                        '<small class="panelist-role ' + esc(role).toLowerCase() + '">' + esc(role) + '</small></span>' +
                        '<span class="sa-match-wrap"><span class="sa-match-pct">' + pct + '</span>' +
                        '<span class="sa-match match-' + esc(p.Expertise).toLowerCase() + '">' + esc(p.Expertise) + '</span></span></div>';
                }).join('');

                overlay.classList.add('open');
                overlay.setAttribute('aria-hidden', 'false');
                document.body.style.overflow = 'hidden';
                loadManuscript(id, d.HasManuscriptPdf);
            })
            .catch(function () { alert('Unable to load schedule details.'); });
    }

    function closeModal() {
        overlay.classList.remove('open');
        overlay.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
        currentId = null;
        clearManuscript();
    }

    // Any element with data-sa-open + data-id opens the (view-only) pop-up
    document.addEventListener('click', function (e) {
        var t = e.target;
        if (!(t instanceof Element)) return;
        var trigger = t.closest('[data-sa-open]');
        if (!trigger) return;
        e.preventDefault();
        openModal(trigger.dataset.id);
    });
    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var t = e.target;
        if (!(t instanceof Element)) return;
        var trigger = t.closest('[data-sa-open]');
        if (!trigger || t.closest('button, a, input, select, textarea')) return;
        e.preventDefault();
        openModal(trigger.dataset.id);
    });

    try {
        var wanted = new URLSearchParams(window.location.search).get('open');
        if (wanted) {
            openModal(wanted);
            if (window.history && history.replaceState) history.replaceState(null, '', window.location.pathname);
        }
    } catch (e) { }

    $('saX').addEventListener('click', closeModal);
    $('saClose').addEventListener('click', closeModal);
    $('saPdfPrev').addEventListener('click', function () { if (pdfPageNumber > 1) { pdfPageNumber--; renderManuscriptPage(); } });
    $('saPdfNext').addEventListener('click', function () { if (pdfDocument && pdfPageNumber < pdfDocument.numPages) { pdfPageNumber++; renderManuscriptPage(); } });
    $('saPdfZoomOut').addEventListener('click', function () { pdfZoom = Math.max(.6, pdfZoom - .15); renderManuscriptPage(); });
    $('saPdfZoomIn').addEventListener('click', function () { pdfZoom = Math.min(2, pdfZoom + .15); renderManuscriptPage(); });
    window.addEventListener('resize', function () { if (pdfDocument && overlay.classList.contains('open')) renderManuscriptPage(); });
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
})();
