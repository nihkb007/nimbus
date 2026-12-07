// Nimbus REST resource: GET /v1/admin/package/{id}/file (Admin enrollment package download). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminPackageFile', request, response);
})(request, response);
