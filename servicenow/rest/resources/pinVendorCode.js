// Nimbus REST resource: POST /v1/admin/vendors/{id}/code (Admin vendor new code). Nimbus Admins only; the new code is returned once.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinVendorCode', request, response);
})(request, response);
