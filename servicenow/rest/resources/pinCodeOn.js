// Nimbus REST resource: POST /v1/admin/techcodes/{id}/on (Admin tech code on). Nimbus Admins only.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinCodeOn', request, response);
})(request, response);
