/**
 * Nimbus Scripted REST glue: turns a ServiceNow request into the processor's context, runs one
 * handler, and writes the contract's shapes: { result: ... } on success, HTTP status plus
 * { error: { code, message } } on failure, never a stack trace. Never logs request bodies,
 * headers or tokens. Source of truth: servicenow/script_includes/IntuneImagingRest.js.
 */
var IntuneImagingRest = Class.create();
IntuneImagingRest.prototype = {
    initialize: function () {},

    // Handlers that read a JSON body (ServiceNow refuses body access on GET), with the largest body
    // each accepts in characters (as the mock: anything bigger is 413 too_large, never parsed). (28b) An event may carry a
    // drivers report of up to 100,000 characters of data (IntuneImagingProcessor.DRIVERS_DATA_MAX), so its body may be 131,072.
    BODY: { hello: 16384, batchCheck: 65536, batchExcel: 1500000, batchCreate: 262144, batchCancel: 1024, batchCancelOne: 1024, event: 131072, techAssign: 65536, techClaim: 65536, startJobSoftware: 8192, techControl: 65536, techCancel: 1024, deviceControl: 1024, screen: 420000,
        adminSave: 65536, adminCredential: 4096, adminPackageSccm: 1024, renewTemplate: 400000, renewStart: 1024, renewSignIn: 8192, renewCancel: 1024, renewRetest: 1024, adminServerLinks: 1024, adminSiteSave: 16384, adminSiteDelete: 1024, adminSubnetAdd: 4096, adminSubnetDismiss: 1024, adminSubnetRestore: 1024, adminLearnedRemove: 1024, adminModelRuleState: 2048, adminAccessGrant: 4096, adminAccessRemove: 1024, adminSitesImport: 131072, mediaBuild: 4096, mediaState: 1024, mediaDownload: 1024, mediaDiagnostics: 1024, mediaServerUpdate: 1024, mediaServerLinks: 1024, mediaServerKey: 1024,
        menuPin: 1024, menuStart: 8192, pinSet: 1024, pinVendorAdd: 8192,
        seqCreate: 4096, seqUpdate: 8192, seqNewVersion: 1024, seqSaveVersion: 131072, seqVersionState: 4096,
        contentWindowsSave: 8192, contentDriverSave: 8192, contentFileNew: 4096, contentFilePartsPublish: 16384, contentStepSave: 32768, contentUseApply: 8192, contentWindowsSync: 1024, contentWindowsBuild: 1024, adminImport: 1048576, adminTechPassword: 1024, adminDomainTest: 1024, appNotesRead: 16384, azureTestDone: 4096, enrollCode: 4096, enrollClaim: 4096, insightsAzureRetry: 1024, insightsErrorNote: 8192, dashSave: 16384 },

    run: function (handler, request, response) {
        try {
            var ctx = { params: {}, query: {}, body: '', token: '', clientIp: this.clientIp() };
            var pp = request.pathParams || {};
            for (var k in pp) ctx.params[k] = String(pp[k]);
            var qp = request.queryParams || {};
            for (var q in qp) {
                var v = qp[q];
                ctx.query[q] = (v !== null && typeof v === 'object' && v.length !== undefined) ? String(v[0]) : String(v);
            }
            var auth = String(request.getHeader('Authorization') || '');
            ctx.token = /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, '').replace(/\s+$/, '') : '';
            if (this.BODY[handler]) {
                try { ctx.body = request.body ? String(request.body.dataString || '') : ''; } catch (e) { ctx.body = ''; }
                if (ctx.body.length > this.BODY[handler]) IntuneImagingUtil.fail(413, 'too_large', 'The request body is too large');
            }
            // admin* handlers (Imaging > Settings) live in IntuneImagingAdmin.
            var p = /^(admin|media)/.test(handler) ? new IntuneImagingAdmin(ctx) : /^(menu|pin)/.test(handler) ? new IntuneImagingMenu(ctx) :
                /^seq/.test(handler) ? new IntuneImagingBuilder(ctx) : /^content/.test(handler) ? new IntuneImagingContent(ctx) :
                /^start/.test(handler) ? new IntuneImagingStart(ctx) : /^status/.test(handler) ? new IntuneImagingStatus(ctx) : /^insights/.test(handler) ? new IntuneImagingInsights(ctx) :
                /^diag/.test(handler) ? new IntuneImagingDiagnostics(ctx) : /^azureTest/.test(handler) ? new IntuneImagingAzureTest(ctx) : /^app/.test(handler) ? new IntuneImagingApp(ctx) : /^enroll/.test(handler) ? new IntuneImagingEnroll(ctx) : /^dash/.test(handler) ? new IntuneImagingDashboards(ctx) : /^batch/.test(handler) ? new IntuneImagingBatch(ctx) : /^renew/.test(handler) ? new IntuneImagingRenew(ctx) : new IntuneImagingProcessor(ctx);
            if (typeof p[handler] !== 'function') IntuneImagingUtil.fail(404, 'not_found', 'No such route');
            var out = p[handler]();
            if (out.file) { this.sendFile(response, out.file); return; }
            this.write(response, out.status || 200, { result: out.body });
        } catch (err) {
            if (IntuneImagingUtil.isError(err)) {
                if (err.headers) for (var h in err.headers) if (err.headers.hasOwnProperty(h)) response.setHeader(h, String(err.headers[h]));
                var body = { code: err.code, message: err.message };
                if (err.extra) for (var x in err.extra) if (err.extra.hasOwnProperty(x)) body[x] = err.extra[x];
                this.write(response, err.status, { error: body });
            } else {
                gs.error('Nimbus API ' + handler + ' failed: ' + (err && err.message ? err.message : String(err)));
                this.write(response, 500, { error: { code: 'server_error', message: 'The server could not complete the request' } });
            }
        }
    },

    // The caller's address as ServiceNow sees it, never a header the caller sets. Proven on dev
    // (2026-10-02): in a guest REST session gs.getSession().getClientIP() is null, while the
    // transaction's remote address is the real caller and does not change when the caller sends
    // X-Forwarded-For, True-Client-IP or X-Real-IP (ServiceNow's edge replaces X-Forwarded-For;
    // the other two pass through untouched, so they are never read).
    clientIp: function () {
        var ip = '';
        try { ip = String(GlideTransaction.get().getRemoteAddr() || ''); } catch (e) { ip = ''; }
        if (!ip || ip === 'null') {
            try { ip = String(gs.getSession().getClientIP() || ''); } catch (e2) { ip = ''; }
        }
        if (ip === 'null') ip = '';
        return ip.replace(/^\s+|\s+$/g, '').slice(0, 45);
    },

    write: function (response, status, obj) {
        response.setStatus(status);
        response.setContentType('application/json');
        response.setHeader('Cache-Control', 'no-store');
        response.getStreamWriter().writeString(JSON.stringify(obj));
    },

    // A file a handler hands back (the enrollment package for a Nimbus Admin): streamed from its attachment, never kept or logged.
    sendFile: function (response, f) {
        response.setStatus(200);
        response.setContentType('application/octet-stream');
        response.setHeader('Cache-Control', 'no-store');
        response.setHeader('Content-Disposition', 'attachment; filename="' + String(f.name).replace(/[^A-Za-z0-9._-]/g, '_') + '"');
        response.getStreamWriter().writeStream(new GlideSysAttachment().getContentStream(f.attachment));
    },

    type: 'IntuneImagingRest'
};
