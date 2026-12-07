// Nimbus REST resource: POST /v1/admin/domain/test (Admin domain join test). Signed-in Nimbus Admins only (checked in IntuneImagingAdmin).
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminDomainTest', request, response);
})(request, response);
