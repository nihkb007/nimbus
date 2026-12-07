// Nimbus REST resource: GET /v1/admin/package (Admin enrollment package). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminPackage', request, response);
})(request, response);
