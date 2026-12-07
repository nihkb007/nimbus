// Nimbus REST resource: GET /v1/admin/export (settings to a file). Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminExport', request, response);
})(request, response);
