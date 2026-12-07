// Nimbus REST resource: GET /v1/admin/domain/test (Admin domain join test result). Signed-in Nimbus Admins only (checked in IntuneImagingAdmin).
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminDomainTestGet', request, response);
})(request, response);
