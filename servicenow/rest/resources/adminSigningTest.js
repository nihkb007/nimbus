// Nimbus REST resource: GET /v1/admin/signing/test (Admin signing test). Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminSigningTest', request, response);
})(request, response);
