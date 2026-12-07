// Nimbus REST resource: POST /v1/tech/pin (Tech set PIN). Signed-in Nimbus Technician, checked in IntuneImagingMenu.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinSet', request, response);
})(request, response);
