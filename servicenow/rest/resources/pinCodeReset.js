// Nimbus REST resource: POST /v1/admin/techcodes/{id}/reset (Admin tech code reset). Nimbus Admins only.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinCodeReset', request, response);
})(request, response);
