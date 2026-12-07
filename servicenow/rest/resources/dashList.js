// Nimbus REST resource: GET /v1/dashboards (the Dashboards list for kiosk displays, with the task sequences that pick each). Signed-in Nimbus Technician, checked in IntuneImagingDashboards.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('dashList', request, response);
})(request, response);
