// Nimbus REST resource: GET /v1/admin/pins (Admin PIN list). Nimbus Admin, checked in IntuneImagingMenu.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinList', request, response);
})(request, response);
