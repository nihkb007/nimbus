// Nimbus REST resource: POST /v1/dashboards { id?, name, pages, everySeconds, kiosk, teams, account, sites, active } (adds a dashboard, changes one or turns it off or on; never deletes). Signed-in Nimbus Admin, checked in IntuneImagingDashboards.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('dashSave', request, response);
})(request, response);
