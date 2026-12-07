// Nimbus REST resource: POST /v1/admin/vendors (Admin vendor add). Nimbus Admins only; the new code is returned once.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinVendorAdd', request, response);
})(request, response);
