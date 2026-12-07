// Nimbus REST resource: POST /v1/admin/techcodes/{id}/off (Admin tech code off). Nimbus Admins only.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinCodeOff', request, response);
})(request, response);
