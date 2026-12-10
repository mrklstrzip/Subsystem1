(function () {
    'use strict';

    function $(id) { return document.getElementById(id); }

    var config = $('saConfig');
    if (!config) return; // page has no schedule pop-up

    var detailsUrl = config.dataset.detailsUrl;
    var approveUrl = config.dataset.approveUrl;
    var rejectUrl = config.dataset.rejectUrl;
    var manuscriptUrl = config.dataset.manuscriptUrl;
    var tokenInput = document.querySelector('input[name="__RequestVerificationToken"]');
    var token = tokenInput ? tokenInput.value : '';

    var overlay = $('saOverlay');
    var approveBtn = $('saApprove');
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
        var saPage = 1;
        var saPageSize = 8;
        var applyFilters = function () {
            var q = $('saSearch').value.trim().toLowerCase();
            var p = $('fProgram').value, s = $('fStatus').value, a = $('fAdviser').value;
            var sy = $('fSY') ? $('fSY').value : 'all';
            var rows = Array.prototype.slice.call(document.querySelectorAll('#saTable tbody tr[data-id]'));
            var matchingRows = rows.filter(function (tr) {
                var field = tr.dataset.search;
                var yearMatches = !sy || sy === 'all' || !tr.dataset.sy || tr.dataset.sy === sy;
                return (!q || (field || '').indexOf(q) > -1) &&
                    (!p || tr.dataset.program === p) &&
                    (!s || tr.dataset.status === s) &&
                    (!a || tr.dataset.adviser === a) && yearMatches;
            });
            var totalPages = Math.max(1, Math.ceil(matchingRows.length / saPageSize));
            saPage = Math.min(saPage, totalPages);
            rows.forEach(function (tr) { tr.style.display = 'none'; });
            matchingRows.slice((saPage - 1) * saPageSize, saPage * saPageSize).forEach(function (tr) { tr.style.display = ''; });

            var empty = $('saEmpty');
            if (matchingRows.length) {
                empty.style.display = 'none';
            } else {
                empty.textContent = rows.length === 0 ? 'No submitted schedules yet.' :
                    q ? 'No Matching Schedules Found' : 'No schedules match the selected filters.';
                empty.style.display = 'block';
            }
            document.querySelectorAll('#saTable .sy-empty-row').forEach(function (row) {
                row.style.display = 'none';
            });

            $('saPaginationSummary').textContent = 'Showing ' + (matchingRows.length ? (saPage - 1) * saPageSize + 1 : 0) + '-' + Math.min(saPage * saPageSize, matchingRows.length) + ' of ' + matchingRows.length + ' schedules';
            var controls = $('saPaginationControls');
            controls.textContent = '';
            function addPageButton(label, page, active, disabled) {
                var button = document.createElement('button');
                button.type = 'button';
                button.className = 'schedule-page-link' + (active ? ' active' : '');
                button.textContent = label;
                button.disabled = !!disabled;
                if (active) button.setAttribute('aria-current', 'page');
                button.addEventListener('click', function () { saPage = page; applyFilters(); });
                controls.appendChild(button);
            }
            if (saPage > 1) addPageButton('Previous', saPage - 1, false, false);
            for (var pageNumber = Math.max(1, saPage - 2); pageNumber <= Math.min(totalPages, saPage + 2); pageNumber++) {
                addPageButton(String(pageNumber), pageNumber, pageNumber === saPage, false);
            }
            if (saPage < totalPages) addPageButton('Next', saPage + 1, false, false);
        };
        $('saSearch').addEventListener('input', function () { saPage = 1; applyFilters(); });
        ['fSY', 'fProgram', 'fStatus', 'fAdviser'].forEach(function (id) {
            if ($(id)) $(id).addEventListener('change', function () { saPage = 1; applyFilters(); });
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
                if ($('mBuilding')) $('mBuilding').textContent = d.Building || '-';
                $('mRoom').textContent = d.Room;

                // the Dean's reason, when this schedule was sent back to the Capstone Coordinator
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

                var approved = d.Status === 'Approved';
                // the Admin copy of this pop-up is view only: it has no Approve button
                if (approveBtn) {
                    approveBtn.disabled = approved;
                    approveBtn.textContent = approved ? 'APPROVED' : 'APPROVE';
                }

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

    // Any element with data-sa-open + data-id opens the pop-up (works on both pages)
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
    $('saPdfZoomOut').addEventListener('click', function () { pdfZoom = Math.max(.5, pdfZoom / 1.2); renderManuscriptPage(); });
    $('saPdfZoomIn').addEventListener('click', function () { pdfZoom = Math.min(3, pdfZoom * 1.2); renderManuscriptPage(); });
    window.addEventListener('resize', function () { if (pdfDocument && overlay.classList.contains('open')) renderManuscriptPage(); });
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

    /* ---------- Reject (the schedule goes back to the Capstone Coordinator, under Review) ---------- */
    var rejectConfirm = $('saRejectConfirm');
    if (rejectConfirm && rejectUrl) {
        rejectConfirm.addEventListener('click', function () {
            var reasonBox = $('saRejectReason');
            var reasonError = $('saRejectError');
            var reason = reasonBox.value.trim();
            if (!currentId) return;
            if (!reason) { reasonError.hidden = false; return; }
            reasonError.hidden = true;
            if (rejectConfirm.disabled) return;
            rejectConfirm.disabled = true;

            var body = new URLSearchParams();
            body.append('id', currentId);
            body.append('reason', reason);
            body.append('__RequestVerificationToken', token);

            fetch(rejectUrl, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'X-Requested-With': 'XMLHttpRequest'
                },
                body: body.toString()
            })
                .then(function (r) { return r.json(); })
                .then(function (res) {
                    if (res && res.unauthorized) { expired(); return; }
                    if (!res.success) {
                        reasonError.textContent = res.message || 'Rejecting the schedule failed.';
                        reasonError.hidden = false;
                        return;
                    }

                    var row = document.querySelector('tr[data-id="' + currentId + '"]');
                    if (row) {
                        var badge = row.querySelector('.sa-status');
                        if (badge) {
                            // Schedule Approval page: the row now reads Rejected
                            row.dataset.status = 'Rejected';
                            setStatusBadge(badge, 'Rejected');
                        } else {
                            // Dashboard "To Approve" table: it is no longer pending
                            row.remove();
                        }
                    }

                    var rejectedTitle = $('mTitle').textContent;
                    var rejectOverlay = $('saRejectOverlay');
                    rejectOverlay.classList.remove('open');
                    rejectOverlay.setAttribute('aria-hidden', 'true');
                    closeModal();
                    if (window.Notice) Notice.success('Schedule rejected', '"' + rejectedTitle + '" was sent back to the Capstone Coordinator.');
                })
                .catch(function () {
                    reasonError.textContent = 'Something went wrong. Please try again.';
                    reasonError.hidden = false;
                })
                .then(function () { rejectConfirm.disabled = false; });
        });
    }

    /* ---------- Approve ---------- */
    if (approveBtn) approveBtn.addEventListener('click', function () {
        if (!currentId || approveBtn.disabled) return;
        approveBtn.disabled = true;

        var body = new URLSearchParams();
        body.append('id', currentId);
        body.append('__RequestVerificationToken', token);

        fetch(approveUrl, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'X-Requested-With': 'XMLHttpRequest'
            },
            body: body.toString()
        })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (res && res.unauthorized) { expired(); return; }
                if (!res.success) {
                    alert(res.message || 'Approval failed.');
                    approveBtn.disabled = false;
                    return;
                }

                var row = document.querySelector('tr[data-id="' + currentId + '"]');
                if (row) {
                    // Approved schedules leave Schedule Approval (and the Dashboard list); they now show in Defense Schedule as Upcoming
                    row.remove();
                    var searchBox = $('saSearch');
                    if (searchBox) searchBox.dispatchEvent(new Event('input'));
                }
                var approvedTitle = $('mTitle').textContent;
                closeModal();
                if (window.Notice) Notice.success('Schedule approved', '"' + approvedTitle + '" has been approved and moved to Defense Schedule as Upcoming.');
            })
            .catch(function () {
                alert('Something went wrong.');
                approveBtn.disabled = false;
            });
    });
})();
