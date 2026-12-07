// Nimbus REST resource: POST /v1/admin/pins/{userId}/reset (Admin PIN reset). Nimbus Admin, checked in IntuneImagingMenu.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinReset', request, response);
})(request, response);
