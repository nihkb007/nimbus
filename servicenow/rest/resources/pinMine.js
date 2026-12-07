// Nimbus REST resource: GET /v1/tech/pin (Tech my PIN). Signed-in Nimbus Technician, checked in IntuneImagingMenu.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinMine', request, response);
})(request, response);
