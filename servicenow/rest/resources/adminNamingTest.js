// Nimbus REST resource: GET /v1/admin/naming/test (the name a serial would get). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminNamingTest', request, response);
})(request, response);
